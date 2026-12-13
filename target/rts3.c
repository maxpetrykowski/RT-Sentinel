#include "rts3.h"
#include <time.h>
#include <limits.h>
#include <string.h>
#include <inttypes.h>

static int ns(const struct timespec *ts, uint64_t *out) {
    if (!out || ts->tv_sec<0 || ts->tv_nsec<0 || ts->tv_nsec>=1000000000L ||
        (uint64_t)ts->tv_sec>(UINT64_MAX-(uint64_t)ts->tv_nsec)/1000000000u)
        return RTS3_RANGE;
    *out=(uint64_t)ts->tv_sec*1000000000u+(uint64_t)ts->tv_nsec;
    return RTS3_OK;
}
int rts3_now(uint64_t *out) {
    struct timespec t;
    return clock_gettime(CLOCK_MONOTONIC,&t) ? RTS3_CLOCK : ns(&t,out);
}
int rts3_resolution(uint64_t *out) {
    struct timespec t;
    return clock_getres(CLOCK_MONOTONIC,&t) ? RTS3_CLOCK : ns(&t,out);
}

static int token(const char *value) {
    for (unsigned i=0;i<33;i++) {
        unsigned char c=(unsigned char)value[i];
        if (!c) return i>0;
        if (!(('A'<=c && c<='Z') || ('a'<=c && c<='z') || ('0'<=c && c<='9') ||
              (i && (c=='_' || c=='.' || c=='-')))) return 0;
    }
    return 0;
}
int rts3_validate(const rts3_contract *s,uint64_t epoch) {
    static const char *ipc[]={"start","prepare","request","service","hold","return"};
    if (!s || !token(s->key) || !token(s->profile) ||
        !s->count || s->count>RTS3_JOBS || s->phases<2 || s->phases>RTS3_PHASES ||
        s->offset>RTS3_HOUR || s->period>RTS3_HOUR || !s->deadline ||
        s->deadline>s->period) return RTS3_ARGUMENT;
    int sync=strcmp(s->profile,"ipc")==0;
    if (sync ? s->phases!=6 : strcmp(s->profile,"pipeline")!=0) return RTS3_ARGUMENT;
    uint64_t total=0;
    for (unsigned i=0;i<s->phases;i++) {
        const rts3_phase *p=&s->phase[i];
        if (!token(p->name) || p->budget>RTS3_HOUR ||
            (sync && strcmp(p->name,ipc[i])) || (!i && strcmp(p->name,"start")))
            return RTS3_ARGUMENT;
        for (unsigned j=0;j<i;j++)
            if (!strcmp(s->phase[j].name,p->name)) return RTS3_ARGUMENT;
        total+=p->budget;
    }
    /* count <= 10k and every term <= 1h, so this relative grid fits. */
    uint64_t last=s->offset+(s->count-1)*s->period+s->deadline;
    if (total!=s->deadline || epoch>UINT64_MAX-last) return RTS3_RANGE;
    return RTS3_OK;
}
int rts3_init(rts3_recorder *r,const rts3_contract *s,uint64_t epoch,
              rts3_job *jobs,size_t capacity,unsigned policy,unsigned priority) {
    if (!r || !jobs || !s || s->count>capacity) return RTS3_ARGUMENT;
    int rc=rts3_validate(s,epoch);
    if (rc) return rc;
    memset(jobs,0,sizeof(*jobs)*s->count);
    *r=(rts3_recorder){.spec=*s,.jobs=jobs,.epoch=epoch,.capacity=capacity,
                       .policy=policy,.priority=priority};
    return RTS3_OK;
}
int rts3_release(const rts3_recorder *r,unsigned id,uint64_t *release) {
    if (!r || !release || !r->jobs || id>=r->spec.count || id>=r->capacity)
        return RTS3_ARGUMENT;
    *release=r->epoch+r->spec.offset+id*r->spec.period;
    return RTS3_OK;
}
static int reject(rts3_recorder *r,int code) {
    if (r && r->rejected<UINT_MAX) ++r->rejected;
    return code;
}
int rts3_mark_at(rts3_recorder *r,unsigned id,unsigned phase,uint64_t stamp) {
    uint64_t release;
    if (rts3_release(r,id,&release) || phase>=r->spec.phases || phase>=RTS3_PHASES)
        return reject(r,RTS3_ARGUMENT);
    rts3_job *j=&r->jobs[id];
    if (j->used!=phase || stamp<release || (phase && stamp<j->end[phase-1]))
        return reject(r,RTS3_ORDER);
    if (stamp-release>RTS3_HOUR) return reject(r,RTS3_RANGE);
    if (!phase && id && (r->jobs[id-1].used!=r->spec.phases ||
        stamp<r->jobs[id-1].end[r->spec.phases-1])) return reject(r,RTS3_ORDER);
    j->end[phase]=stamp;
    j->used++;
    return RTS3_OK;
}
int rts3_mark(rts3_recorder *r,unsigned id,unsigned phase) {
    uint64_t now;
    int rc=rts3_now(&now);
    return rc ? reject(r,rc) : rts3_mark_at(r,id,phase,now);
}

/* Trusted post-capture path. All variable strings use the same restricted alphabet. */
#define OUT(...) do { if (fprintf(file,__VA_ARGS__)<0) return RTS3_IO; } while (0)
int rts3_write(FILE *file,const rts3_session *m,const rts3_recorder *records,
               size_t count,int synthetic) {
    if (!file || !m || !records || !count || count>RTS3_STREAMS ||
        (synthetic!=0 && synthetic!=1) || !m->resolution || m->resolution>RTS3_HOUR ||
        !token(m->application) || !token(m->revision) || !token(m->run) ||
        !token(m->environment) || !token(m->workload)) return RTS3_ARGUMENT;
    unsigned jobs=0,written=0;
    uint64_t dropped=0;
    int partial=0;
    /* Match the 5 MiB reader envelope conservatively before writing anything. */
    size_t bytes=640;
    for (size_t i=0;i<count;i++) {
        const rts3_recorder *r=&records[i];
        const rts3_contract *s=&r->spec;
        if (!r->jobs || r->epoch!=m->epoch || r->capacity<s->count ||
            rts3_validate(s,m->epoch)) return RTS3_ARGUMENT;
        for (size_t j=0;j<i;j++)
            if (!strcmp(records[j].spec.key,s->key)) return RTS3_ARGUMENT;
        jobs+=s->count;
        if (jobs>RTS3_JOBS) return RTS3_RANGE;
        dropped+=r->rejected;
        bytes+=768;
        for (unsigned j=0;j<s->count;j++) {
            unsigned used=r->jobs[j].used;
            if (used>s->phases) return RTS3_ARGUMENT;
            if (used!=s->phases) partial=1;
            bytes+=used*(strlen(s->key)+38);
        }
    }
    if (bytes>5u*1024u*1024u) return RTS3_RANGE;
    OUT("{\"schema\":3,\"origin\":\"%s\",\"unit\":\"ns\",\"clock\":\"CLOCK_MONOTONIC\","
        "\"application\":\"%s\",\"revision\":\"%s\",\"run\":\"%s\",\"environment\":\"%s\","
        "\"workload\":\"%s\",\"epoch\":\"%" PRIu64 "\",\"resolution\":\"%" PRIu64 "\",\"streams\":[",
        synthetic?"synthetic":"qnx",m->application,m->revision,m->run,m->environment,
        m->workload,m->epoch,m->resolution);
    for (size_t i=0;i<count;i++) {
        const rts3_recorder *r=&records[i];
        const rts3_contract *s=&r->spec;
        OUT("%s[\"%s\",\"%s\",%u,\"%" PRIu64 "\",\"%" PRIu64 "\",\"%" PRIu64 "\",%u,%u",
            i?",":"",s->key,s->profile,s->count,s->offset,s->period,s->deadline,r->policy,r->priority);
        for (unsigned j=0;j<s->phases;j++)
            OUT(",\"%s\",\"%" PRIu64 "\"",s->phase[j].name,s->phase[j].budget);
        OUT("]");
    }
    OUT("],\"events\":[");
    for (size_t i=0;i<count;i++) {
        const rts3_recorder *r=&records[i];
        for (unsigned id=0;id<r->spec.count;id++)
            for (unsigned j=0;j<r->jobs[id].used;j++) {
                OUT("%s[\"%s\",%u,%u,\"%" PRIu64 "\"]",written?",":"",
                    r->spec.key,id,j,r->jobs[id].end[j]);
                written++;
            }
    }
    OUT("],\"written\":%u,\"dropped\":%" PRIu64 "}\n",written,dropped);
    if (fflush(file) || ferror(file)) return RTS3_IO;
    return partial || dropped ? RTS3_PARTIAL : RTS3_OK;
}
