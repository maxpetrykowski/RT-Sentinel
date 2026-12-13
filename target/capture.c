#include "capture.h"
#include <inttypes.h>
#include <time.h>

int rts_now(uint64_t *ns) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t) == -1 || t.tv_sec < 0) return -1;
    *ns = (uint64_t)t.tv_sec * UINT64_C(1000000000) + (uint64_t)t.tv_nsec;
    return 0;
}

int rts_mark(rts_buffer *b, unsigned id, enum rts_event e, uint64_t ns) {
    if (!b) return -1;
    if (id >= RTS_MAX_JOBS || (unsigned)e >= EVENT_COUNT || (b->rows[id].seen & (1u << e))) {
        b->errors++;
        return -1;
    }
    b->rows[id].seen |= 1u << e;
    b->rows[id].t[e] = ns;
    return 0;
}

int rts_write(FILE *out, const rts_buffer *b, char scenario, char pair, uint64_t origin,
              int policy, int priority, uint64_t resolution) {
    static const char *names[] = {"release","start","send","receive","processed","reply","return","deadline"};
    if (!b || !out || b->errors) return -1;
    const int gate = pair=='Q';
    for (unsigned i=0; i<RTS_MAX_JOBS; ++i)
        if (b->rows[i].seen != (1u<<EVENT_COUNT)-1u ||
            (gate && b->receive_intent[i]>b->rows[i].t[RECEIVE])) return -1;
    fprintf(out,"{\"schema\":%d,\"origin\":\"qnx\",\"unit\":\"ns\",\"clock\":\"CLOCK_MONOTONIC\","
            "\"task\":\"sample-service\",\"environment\":\"qnx8-x64-lab\",\"revision\":\"ipc3\","
            "\"scenario\":\"%c\",\"pair\":\"%c\",\"count\":%u,\"period\":\"200000000\","
            "\"budget\":[\"16000000\",\"32000000\",\"8000000\",\"32000000\",\"20000000\",\"12000000\"],"
            "\"start\":\"%" PRIu64 "\",\"resolution\":\"%" PRIu64 "\",\"policy\":%d,\"priority\":%d,"
            "\"events\":[\n",gate?2:1,scenario,pair,RTS_MAX_JOBS,origin,resolution,policy,priority);
    for (unsigned i=0; i<RTS_MAX_JOBS; ++i)
        for (unsigned j=0; j<EVENT_COUNT; ++j)
            fprintf(out,"%s[%u,\"%s\",\"%" PRIu64 "\"]\n",(i||j)?",":"",i,names[j],b->rows[i].t[j]);
    if (gate) {
        for (unsigned i=0;i<RTS_MAX_JOBS;++i)
            fprintf(out,",[%u,\"listen\",\"%" PRIu64 "\"]\n",i,b->receive_intent[i]);
    }
    fprintf(out,"],\"written\":%u,\"dropped\":0}\n",RTS_MAX_JOBS*(EVENT_COUNT+(unsigned)gate));
    return fflush(out) || ferror(out) ? -1 : 0;
}
