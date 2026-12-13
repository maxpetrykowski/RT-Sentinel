/* Non-safety-critical, local, two-thread IPC example. */
#include "capture.h"
#include "timeout.h"
#include <sys/neutrino.h>
#include <pthread.h>
#include <errno.h>
#include <sched.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

typedef struct { unsigned id; unsigned delay; unsigned value; } request;
typedef struct { unsigned id; unsigned result; uint64_t received, processed, replying, listening; } response;
typedef union { struct _pulse pulse; request job; } envelope;
static rts_buffer recording;
static int chid;
typedef struct {
    uint64_t first;
    char mode, pair;
} schedule;
static char intervention(char mode,unsigned id);

static int sleep_until(uint64_t ns) {
    struct timespec when = {(time_t)(ns/1000000000u), (long)(ns%1000000000u)};
    int rc;
    do { rc=clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&when,NULL); } while (rc==EINTR);
    return rc;
}

/* Arm immediately before the corresponding kernel call. */
static int guard_ipc(int flags) {
    uint64_t limit=UINT64_C(2000000000);
    return TimerTimeout(CLOCK_MONOTONIC,flags,NULL,&limit,NULL);
}

static void *service(void *data) {
    const schedule *grid=data;
    for (unsigned i=0;i<RTS_MAX_JOBS;) {
        envelope box;
        struct _msg_info info;
        response ans={0};
        if (grid->pair=='Q') {
            if (intervention(grid->mode,i)=='Q' &&
                sleep_until(grid->first+i*200*RTS_MS+150*RTS_MS)) break;
            if (rts_now(&ans.listening)) break;
        }
        if (guard_ipc(_NTO_TIMEOUT_RECEIVE)<0) break;
        int rcvid=MsgReceive(chid,&box,sizeof box,&info);
        if (rcvid<0) break;
        if (rcvid==0) continue;
        if (rts_now(&ans.received) || info.msglen!=(int)sizeof(request) ||
            box.job.id!=i || box.job.delay>160u) {
            MsgError(rcvid,EINVAL);
            break;
        }
        ans.id=box.job.id;
        ans.result=box.job.value*3u+7u;
        if (rts_now(&ans.processed) ||
            (box.job.delay && sleep_until(ans.processed+box.job.delay*RTS_MS)) ||
            rts_now(&ans.replying)) {
            MsgError(rcvid,EIO);
            break;
        }
        if (MsgReply(rcvid,0,&ans,sizeof ans)<0) break;
        ++i;
        if (i==RTS_MAX_JOBS) return NULL;
    }
    return &recording;
}

/* Each intervention is anchored to a boundary and has a fixed upper request.
   OS scheduling can extend the observed wait. The fault label never enters the analyzer. */
static char intervention(char mode,unsigned id) {
    if (id%6u!=2u || mode=='F') return 'A';
    return mode=='E' ? "BCDX"[id/6u] : mode;
}

static int transact(int coid,unsigned i,char mode,uint64_t r) {
    char f=intervention(mode,i);
    unsigned work=f=='B'?150u:(f=='X'?71u:0u);
    request req={i,f=='D'?150u:(f=='X'?79u:0u),i+1u};
    response a={0};
    uint64_t s,sub,end;
    if (sleep_until(r+(f=='C'?150u:0u)*RTS_MS) || rts_now(&s)) return -1;
    if (work && sleep_until(s+work*RTS_MS)) return -1;
    if (rts_now(&sub) || guard_ipc(_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY)<0) return -1;
    if (MsgSend(coid,&req,sizeof req,&a,sizeof a)!=0 || rts_now(&end)) return -1;
    if (a.id!=i || a.result!=req.value*3u+7u) return -1;
    if (a.listening>a.received) return -1;
    recording.receive_intent[i]=a.listening;
    uint64_t marks[EVENT_COUNT]={r,s,sub,a.received,a.processed,a.replying,end,r+120u*RTS_MS};
    for (unsigned j=0;j<EVENT_COUNT;++j) {
        if (j>0 && j<DEADLINE && marks[j]<marks[j-1]) return -1;
        if (rts_mark(&recording,i,(enum rts_event)j,marks[j])) return -1;
    }
    return 0;
}

static int check_lab(char mode) {
    for (unsigned i=0;i<RTS_MAX_JOBS;i++) {
        uint64_t *t=recording.rows[i].t;
        char f=intervention(mode,i);
        if ((t[RETURNED]>t[DEADLINE])!=(f!='A')) return 1;
        if (f=='Q' && (recording.receive_intent[i]<t[RELEASE]+150*RTS_MS ||
                       recording.receive_intent[i]<=t[SEND])) return 1;
        if (f=='B' && t[SEND]-t[START]<150*RTS_MS) return 1;
        if (f=='C' && t[START]-t[RELEASE]<150*RTS_MS) return 1;
        if (f=='D' && t[REPLY]-t[PROCESSED]<150*RTS_MS) return 1;
        if (f=='X' && (t[SEND]-t[START]<71*RTS_MS || t[REPLY]-t[PROCESSED]<79*RTS_MS)) return 1;
    }
    return 0;
}

int main(int argc,char **argv) {
    if (argc<2 || argc>3 || strlen(argv[1])!=1 || !strchr("ABCDEFQT",argv[1][0])) return 2;
    char mode=argv[1][0],pair=mode;
    if (mode=='F') {
        if (argc!=3 || strlen(argv[2])!=1 || !strchr("ABCDEQ",argv[2][0])) return 2;
        pair=argv[2][0];
    } else if (argc!=2) return 2;
    int policy;
    struct sched_param param;
    struct timespec res;
    if (pthread_getschedparam(pthread_self(),&policy,&param) || clock_getres(CLOCK_MONOTONIC,&res)) return 3;
    chid=ChannelCreate(_NTO_CHF_PRIVATE);
    if (chid<0) return 4;
    int coid=ConnectAttach(0,0,chid,_NTO_SIDE_CHANNEL,0);
    int status=5;
    pthread_t worker;
    if (coid<0) goto close_channel;
    uint64_t resolution=(uint64_t)res.tv_sec*1000000000u+(uint64_t)res.tv_nsec;
    if (mode=='T') {
        status=probe_timeout(coid,policy,param.sched_priority,resolution);
        goto detach;
    }
    schedule grid={0,mode,pair};
    if (rts_now(&grid.first)) { status=6; goto detach; }
    grid.first+=20*RTS_MS;
    if (pthread_create(&worker,NULL,service,&grid)) goto detach;
    status=0;
    for (unsigned i=0;i<RTS_MAX_JOBS;i++) {
        if (transact(coid,i,mode,grid.first+i*200*RTS_MS)) {status=7;break;}
    }
    void *result=NULL;
    if (pthread_join(worker,&result) || result) status=8;
    if (!status) {
        if (rts_write(stdout,&recording,mode,pair,grid.first,policy,param.sched_priority,resolution)) status=9;
        else if (check_lab(mode)) status=10;
    }
detach:
    if (ConnectDetach(coid)<0 && !status) status=11;
close_channel:
    if (ChannelDestroy(chid)<0 && !status) status=12;
    return status;
}
