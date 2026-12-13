/* Optional private on-target observer. One producer publishes immutable rows.
   No library calls or I/O from the observer on the producer's mutable fields. */
#include "feed.h"
#include <sys/neutrino.h>
#include <stdlib.h>
#include <stdatomic.h>
#include <sched.h>
#include <pthread.h>
#include <string.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>
#include <inttypes.h>
#define MS UINT64_C(1000000)
#define CAPACITY 1334u
static rts3_contract spec={"blocks","pipeline",12u,0,180*MS,100*MS,3,
                                 {{"start",20*MS},{"window",60*MS},{"reduce",20*MS}}};
static rts3_session session={"block-preview","clean","demo","qnx8-x64","window64",0,1};
static rts3_recorder recorder;
static rts3_job jobs[CAPACITY];
static atomic_uint available;
static atomic_int ended;
static int failure,early;
static unsigned emitted;
static int sleep_until(uint64_t t) {
    struct timespec ts={(time_t)(t/1000000000u),(long)(t%1000000000u)};
    int rc;
    do { rc=clock_nanosleep(CLOCK_MONOTONIC,TIMER_ABSTIME,&ts,NULL); } while(rc==EINTR);
    return rc;
}
static int job(unsigned i) {
    uint64_t release;
    if (rts3_release(&recorder,i,&release) || sleep_until(release) ||
        rts3_mark(&recorder,i,0)) return 1;
    int slow=i==3 && !strcmp(session.revision,"slow");
    if (sleep_until(release+(slow?130:25)*MS) || rts3_mark(&recorder,i,1)) return 1;
    unsigned sum=0;
    for (unsigned k=0;k<64;k++) sum+=(k+i)&63;
    if (sum!=2016 || rts3_mark(&recorder,i,2)) return 1;
    atomic_store_explicit(&available,i+1,memory_order_release);
    return 0;
}
static void *watch(void *defer) {
    do {
        int done=atomic_load_explicit(&ended,memory_order_acquire);
        unsigned ready=atomic_load_explicit(&available,memory_order_acquire);
        if (!defer || done) {
            while (emitted<ready) {
                unsigned i=emitted;
                if (rts_feed_row(stdout,&recorder,i)) return &failure;
                ++emitted;
                if (!atomic_load_explicit(&ended,memory_order_acquire) &&
                    atomic_load_explicit(&available,memory_order_acquire)<spec.count) early=1;
            }
        }
        if (done) break;
        uint64_t t;
        if (rts3_now(&t) || sleep_until(t+10*MS)) return &failure;
    } while (1);
    return NULL;
}
/* Deliberate transport failure. The private channel has no receiver. */
static int timeout_demo(void) {
    int ch=ChannelCreate(_NTO_CHF_PRIVATE);
    if (ch<0) return 20;
    int coid=ConnectAttach(0,0,ch,_NTO_SIDE_CHANNEL,0);
    if (coid<0) return 21;
    uint64_t limit=60*MS;
    uint64_t before,after;
    int input=42,output=0;
    if (rts3_now(&before)) return 26;
    if (TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY,
                     NULL,&limit,NULL)<0) return 22;
    int status=MsgSend(coid,&input,sizeof input,&output,sizeof output);
    int err=errno;
    if (rts3_now(&after) || after<before) return 27;
    if (ConnectDetach(coid)<0 || ChannelDestroy(ch)<0) return 23;
    if (status!=-1 || err!=ETIMEDOUT) return 24;
    return printf("X noReceiver 0 ETIMEDOUT MsgSend %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",
                  limit,before,after)<0 || fflush(stdout) ? 25 : 0;
}

/* Thirty alternating-order triplets. Keep every raw duration on the guest. */
#define BATCH 4000u
static rts3_job store[BATCH];
static volatile unsigned result_sink;
static int cost(void) {
    const rts3_contract c={"cost","pipeline",BATCH,0,1,1,2,{{"start",0},{"work",1}}};
    uint64_t raw[30][3];
    uint64_t now;
    if (rts3_now(&now) || now<10000) return 30;
    for (unsigned trial=0;trial<30;trial++) {
        for (unsigned order=0;order<3;order++) {
            unsigned mode=(trial/2+(trial%2?2-order:order))%3;
            uint64_t a,b;
            if (rts3_now(&now) || rts3_init(&recorder,&c,now-10000,store,BATCH,0,0) ||
                rts3_now(&a)) return 31;
            unsigned x=1;
            for (unsigned i=0;i<BATCH;i++) {
                if ((mode==2 && rts3_mark(&recorder,i,0)) ||
                    (mode==1 && rts3_now(&now))) return 32;
                x=1664525u*x+1013904223u;
                result_sink=x;
                if ((mode==2 && rts3_mark(&recorder,i,1)) ||
                    (mode==1 && rts3_now(&now))) return 33;
            }
            if (rts3_now(&b) || b<a || result_sink!=x ||
                (mode==2 && store[BATCH-1].used!=2)) return 34;
            raw[trial][mode]=b-a;
        }
    }
    for (unsigned i=0;i<30;i++)
        if (printf("%u %" PRIu64 " %" PRIu64 " %" PRIu64 "\n",i,
                   raw[i][0],raw[i][1],raw[i][2])<0) return 35;
    return fflush(stdout)?36:0;
}
int main(int argc,char **argv) {
    alarm(12);
    if (argc==2 && !strcmp(argv[1],"timeout")) return timeout_demo();
    if (argc==2 && !strcmp(argv[1],"cost")) return cost();
    if ((argc!=3 && argc!=4) || (strcmp(argv[1],"slow") && strcmp(argv[1],"clean") &&
        strcmp(argv[1],"defer")) || strlen(argv[2])>32 || !argv[2][0]) return 2;
    int defer=!strcmp(argv[1],"defer");
    if (!atomic_is_lock_free(&available) || !atomic_is_lock_free(&ended)) return 3;
    /* Limit the planned grid by whole seconds. No changes after publication. */
    if (strspn(argv[2],"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-_")!=strlen(argv[2])
        || strchr(".-_",argv[2][0])) return 2;
    unsigned seconds=3;
    if (argc==4) {
        if (!argv[3][0] || argv[3][0]=='0' || strlen(argv[3])>3 ||
            strspn(argv[3],"0123456789")!=strlen(argv[3])) return 2;
        seconds=(unsigned)strtoul(argv[3],NULL,10);
        if (seconds<3 || seconds>240) return 2;
        spec.count=seconds*1000u/180u;
    }
    alarm(seconds+6);
    int policy;
    struct sched_param sp;
    if (pthread_getschedparam(pthread_self(),&policy,&sp) || policy<0 || sp.sched_priority<0 ||
        rts3_now(&session.epoch) || rts3_resolution(&session.resolution)) return 4;
    session.epoch+=150*MS;
    strcpy(session.revision,argv[1]);
    strcpy(session.run,argv[2]);
    if (rts3_init(&recorder,&spec,session.epoch,jobs,CAPACITY,(unsigned)policy,
                  (unsigned)sp.sched_priority)) return 5;
    pthread_t reader;
    if (pthread_create(&reader,NULL,watch,defer?&defer:NULL)) return 6;
    unsigned i;
    for (i=0;i<spec.count;i++) if (job(i)) break;
    atomic_store_explicit(&ended,1,memory_order_release);
    void *result=NULL;
    if (pthread_join(reader,&result)) return 7;

    if (result || i!=spec.count || emitted!=spec.count) return 9;
    if (early==defer) return 10;
    return rts_feed_end(stdout,&session,&recorder,1)?8:0;
}
