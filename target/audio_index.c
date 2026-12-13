/* Private QNX 8 demonstration. All audio blocks are generated in memory. */
#include "rts3.h"
#include <sys/neutrino.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <time.h>
#include <errno.h>
#include <string.h>
#include <unistd.h>
#include <sched.h>

#define MS UINT64_C(1000000)
#define N 6
#define FRAMES 64
#define ASSERT(x) do { if (!(x)) return __LINE__; } while (0)
static rts3_recorder rec[2];
static rts3_job storage[2][N];
static rts3_session session={"audio-index","v1","trial","qnx8-x64","preview64",0,1};
static const rts3_contract tracks[]={
    {"left","ipc",N,0,400*MS,150*MS,6,
     {{"start",25*MS},{"prepare",55*MS},{"request",15*MS},
      {"service",25*MS},{"hold",15*MS},{"return",15*MS}}},
    {"right","ipc",N,0,500*MS,180*MS,6,
     {{"start",35*MS},{"prepare",65*MS},{"request",20*MS},
      {"service",25*MS},{"hold",15*MS},{"return",20*MS}}}
};
typedef struct { unsigned stream,id; int16_t pcm[FRAMES]; } block;
typedef struct { unsigned stream,id,peak,energy; uint64_t receipt,done,reply; } summary;
typedef union { struct _pulse pulse; block data; } packet;
static int chid;
static int error_token;
static int until(uint64_t t) {
    struct timespec x={(time_t)(t/1000000000),(long)(t%1000000000)};
    int rc;
    do { rc=clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&x,NULL); } while (rc==EINTR);
    return rc;
}
static int guard(int states) {
    uint64_t limit=2000*MS;
    return TimerTimeout(CLOCK_MONOTONIC,states,NULL,&limit,NULL);
}
static void *server(void *unused) {
    (void)unused;
    unsigned expected[2]={0};
    for (unsigned k=0;k<2*N;) {
        packet p;
        struct _msg_info info;
        summary out={0};
        if (guard(_NTO_TIMEOUT_RECEIVE)<0) return &error_token;
        int rc=MsgReceive(chid,&p,sizeof p,&info);
        if (rc<0) return &error_token;
        if (!rc) continue;
        const block *b=&p.data;
        if (rts3_now(&out.receipt) || info.msglen!=(int)sizeof(block) ||
            b->stream>=2 || b->id>=N || b->id!=expected[b->stream]) {
            MsgError(rc,EINVAL);
            return &error_token;
        }
        out.id=b->id;
        out.stream=b->stream;
        for (unsigned i=0;i<FRAMES;i++) {
            unsigned magnitude=(unsigned)abs((int)b->pcm[i]);
            if (magnitude>1023) { MsgError(rc,ERANGE); return &error_token; }
            if (magnitude>out.peak) out.peak=magnitude;
            out.energy+=magnitude*magnitude;
        }
        if (rts3_now(&out.done) || rts3_now(&out.reply)) {
            MsgError(rc,EIO);
            return &error_token;
        }
        if (MsgReply(rc,0,&out,sizeof out)<0) return &error_token;
        ++expected[out.stream];
        ++k;
    }
    return NULL;
}
static int initialize(unsigned index,const rts3_contract *spec) {
    int policy;
    struct sched_param sp;
    if (pthread_getschedparam(pthread_self(),&policy,&sp) || policy<0 || sp.sched_priority<0)
        return -1;
    return rts3_init(&rec[index],spec,session.epoch,storage[index],N,
                     (unsigned)policy,(unsigned)sp.sched_priority);
}
static int analyze(unsigned index,int coid) {
    rts3_recorder *r=&rec[index];
    if (initialize(index,&tracks[index])) return -1;
    for (unsigned i=0;i<N;i++) {
        uint64_t due,returned;
        block data={.stream=index,.id=i};
        summary reply={0};
        if (rts3_release(r,i,&due) || until(due) || rts3_mark(r,i,0)) return -1;
        /* A block window opens on each grid. v1 defers one window deliberately. */
        int late=index==0 && i==1 && !strcmp(session.revision,"v1");
        if (until(due+(late?200:35)*MS)) return -1;
        unsigned sum=0,maximum=0;
        for (unsigned j=0;j<FRAMES;j++) {
            int v=(int)((j*79u+i*13u+index*19u)%2047u)-1023;
            data.pcm[j]=(int16_t)v;
            sum+=(unsigned)(v*v);
            if ((unsigned)abs(v)>maximum) maximum=(unsigned)abs(v);
        }
        if (rts3_mark(r,i,1) || guard(_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY)<0) return -1;
        if (MsgSend(coid,&data,sizeof data,&reply,sizeof reply)!=0 || rts3_now(&returned)) return -1;
        if (reply.id!=i || reply.stream!=index || reply.peak!=maximum || reply.energy!=sum ||
            rts3_mark_at(r,i,2,reply.receipt) || rts3_mark_at(r,i,3,reply.done) ||
            rts3_mark_at(r,i,4,reply.reply) || rts3_mark_at(r,i,5,returned)) return -1;
    }
    return 0;
}
static void *client(void *arg) {
    unsigned index=*(unsigned*)arg;
    int coid=ConnectAttach(0,0,chid,_NTO_SIDE_CHANNEL,0);
    if (coid<0) return &error_token;
    int rc=analyze(index,coid);
    if (ConnectDetach(coid)<0 || rc) return &error_token;
    return NULL;
}
static int check_pair(void) {
    int overlap=0;
    for (unsigned i=0;i<N;i++) {
        for (unsigned s=0;s<2;s++) {
            uint64_t release;
            if (rts3_release(&rec[s],i,&release)) return 10;
            int miss=storage[s][i].end[5]-release>tracks[s].deadline;
            if (miss!=(s==0 && i==1 && !strcmp(session.revision,"v1"))) return 10;
        }
        for (unsigned j=0;j<N;j++) {
            const uint64_t *x=storage[0][i].end,*y=storage[1][j].end;
            if (x[0]<y[5] && y[0]<x[5]) overlap=1;
        }
    }
    return overlap?0:11;
}
static int audio(void) {
    unsigned ids[2]={0,1};
    pthread_t worker[3];
    unsigned created=0;
    int error=0;
    chid=ChannelCreate(_NTO_CHF_PRIVATE);
    if (chid<0) return 3;
    if (pthread_create(&worker[0],NULL,server,NULL)) error=4;
    else {
        created=1;
        for (unsigned i=0;i<2;i++) {
            if (pthread_create(&worker[i+1],NULL,client,&ids[i])) { error=5;break; }
            created++;
        }
    }
    while (created) {
        void *result=NULL;
        if (pthread_join(worker[--created],&result)) _Exit(6);
        if (result) error=7;
    }
    if (ChannelDestroy(chid)<0) error=8;
    if (error) return error;
    if (rts3_write(stdout,&session,rec,2,0)) return 9;
    return check_pair();
}
/* Separate non-IPC pipeline. Time the creation and reduction of pixel samples. */
static int thumbnail(void) {
    const rts3_contract spec={"tiles","pipeline",4,0,150*MS,100*MS,3,
                              {{"start",20*MS},{"render",50*MS},{"average",30*MS}}};
    strcpy(session.application,"thumbnail");
    strcpy(session.workload,"tiles256");
    ASSERT(!initialize(0,&spec));
    for (unsigned i=0;i<spec.count;i++) {
        uint64_t due;
        unsigned char tile[256];
        unsigned sum=0;
        ASSERT(!rts3_release(&rec[0],i,&due) && !until(due) && !rts3_mark(&rec[0],i,0));
        for (unsigned j=0;j<256;j++) tile[j]=(unsigned char)(j+i);
        ASSERT(!rts3_mark(&rec[0],i,1));
        for (unsigned j=0;j<256;j++) sum+=tile[j];
        ASSERT(!rts3_mark(&rec[0],i,2) && sum==32640u);
    }
    return rts3_write(stdout,&session,rec,1,0)?9:0;
}
static int test(void) {
    session=(rts3_session){"unit","r1","wire","test","fixed",UINT64_C(13000000000000000000),1};
    rts3_contract s={"tile","pipeline",2,1,100,50,3,{{"start",5},{"draw",40},{"save",5}}};
    uint64_t e=session.epoch;
    ASSERT(rts3_init(rec,&s,e,storage[0],1,0,0)==RTS3_ARGUMENT);
    ASSERT(rts3_validate(&s,UINT64_MAX)==RTS3_RANGE);
    s.deadline=49; ASSERT(rts3_validate(&s,e)==RTS3_RANGE); s.deadline=50;
    s.phase[1].name[0]='"'; ASSERT(rts3_validate(&s,e)==RTS3_ARGUMENT); s.phase[1].name[0]='d';
    ASSERT(!rts3_init(rec,&s,e,storage[0],N,0,0));
    ASSERT(rts3_mark_at(rec,0,1,e+4)==RTS3_ORDER);
    ASSERT(rts3_mark_at(rec,2,0,e+5)==RTS3_ARGUMENT);
    ASSERT(rts3_mark_at(rec,0,0,e)==RTS3_ORDER);
    ASSERT(!rts3_mark_at(rec,0,0,e+3));
    ASSERT(rts3_mark_at(rec,0,0,e+4)==RTS3_ORDER && rec->rejected==4);
    FILE *f=tmpfile();
    ASSERT(f && rts3_write(f,&session,rec,1,1)==RTS3_PARTIAL);
    ASSERT(!fclose(f));
    ASSERT(!rts3_init(rec,&s,e,storage[0],N,0,0));
    for (unsigned i=0;i<2;i++) {
        uint64_t base=e+1+i*100;
        ASSERT(!rts3_mark_at(rec,i,0,base+2));
        ASSERT(!rts3_mark_at(rec,i,1,base+43));
        ASSERT(!rts3_mark_at(rec,i,2,base+50+i));
    }
    ASSERT(!rts3_write(stdout,&session,rec,1,1));
    return 0;
}
int main(int argc,char **argv) {
    if (argc==2 && !strcmp(argv[1],"test")) return test();
    if (argc!=3 || strlen(argv[2])>32 ||
        (strcmp(argv[1],"tiles") && strcmp(argv[1],"v1") && strcmp(argv[1],"v2"))) return 2;
    strcpy(session.run,argv[2]);
    if (rts3_now(&session.epoch) || rts3_resolution(&session.resolution)) return 3;
    session.epoch+=150*MS;
    alarm(12);
    if (!strcmp(argv[1],"tiles")) return thumbnail();
    strcpy(session.revision,argv[1]);
    return audio();
}
