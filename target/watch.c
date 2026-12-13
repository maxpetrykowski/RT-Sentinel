/* Optional private on-target observer. One producer publishes immutable rows.
   No library calls or I/O from the observer on the producer's mutable fields. */
#include "rts3.h"
#include <stdatomic.h>
#include <sched.h>
#include <pthread.h>
#include <string.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>
#include <inttypes.h>
#define MS UINT64_C(1000000)
#define COUNT 12u
static const rts3_contract spec={"blocks","pipeline",COUNT,0,180*MS,100*MS,3,
                                 {{"start",20*MS},{"window",60*MS},{"reduce",20*MS}}};
static rts3_session session={"block-preview","clean","demo","qnx8-x64","window64",0,1};
static rts3_recorder recorder;
static rts3_job jobs[COUNT];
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
                uint64_t start=session.epoch+spec.period*i;
                uint64_t elapsed=jobs[i].end[2]-start;
                if (fprintf(stderr,"blocks %u %" PRIu64 " %s\n",i,elapsed,
                            elapsed>spec.deadline?"late":"met")<0 || fflush(stderr))
                    return &failure;
                ++emitted;
                if (!atomic_load_explicit(&ended,memory_order_acquire) &&
                    atomic_load_explicit(&available,memory_order_acquire)<COUNT) early=1;
            }
        }
        if (done) break;
        uint64_t t;
        if (rts3_now(&t) || sleep_until(t+10*MS)) return &failure;
    } while (1);
    return NULL;
}
int main(int argc,char **argv) {
    if (argc!=3 || (strcmp(argv[1],"slow") && strcmp(argv[1],"clean") &&
        strcmp(argv[1],"defer")) || strlen(argv[2])>32 || !argv[2][0]) return 2;
    int defer=!strcmp(argv[1],"defer");
    if (!atomic_is_lock_free(&available) || !atomic_is_lock_free(&ended)) return 3;
    alarm(9);
    int policy;
    struct sched_param sp;
    if (pthread_getschedparam(pthread_self(),&policy,&sp) || policy<0 || sp.sched_priority<0 ||
        rts3_now(&session.epoch) || rts3_resolution(&session.resolution)) return 4;
    session.epoch+=150*MS;
    strcpy(session.revision,argv[1]);
    strcpy(session.run,argv[2]);
    if (rts3_init(&recorder,&spec,session.epoch,jobs,COUNT,(unsigned)policy,
                  (unsigned)sp.sched_priority)) return 5;
    pthread_t reader;
    if (pthread_create(&reader,NULL,watch,defer?&defer:NULL)) return 6;
    unsigned i;
    for (i=0;i<COUNT;i++) if (job(i)) break;
    atomic_store_explicit(&ended,1,memory_order_release);
    void *result=NULL;
    if (pthread_join(reader,&result)) return 7;
    if (rts3_write(stdout,&session,&recorder,1,0)) return 8;
    if (result || i!=COUNT || emitted!=COUNT) return 9;
    if (early==defer) return 10;
    return 0;
}
