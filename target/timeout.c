/* Private application outcome, intentionally no receiver on the channel.
   A missing mark by itself would never be evidence of an IPC timeout. */
#include "capture.h"
#include "timeout.h"
#include <sys/neutrino.h>
#include <errno.h>
#include <inttypes.h>
#include <time.h>
#include <unistd.h>

int probe_timeout(int coid, int policy, int priority, uint64_t resolution) {
    uint64_t release, start, send, observed;
    uint64_t timeout=50*RTS_MS;
    unsigned token=1, result=0;
    if (rts_now(&release) || rts_now(&start)) return 20;

    /* Isolated single-thread probe only. A guard termination is a test failure. */
    alarm(3);
    if (rts_now(&send)) return 21;
    if (TimerTimeout(CLOCK_MONOTONIC,_NTO_TIMEOUT_SEND|_NTO_TIMEOUT_REPLY,
                     NULL,&timeout,NULL)<0) return 22;
    int rc=MsgSend(coid,&token,sizeof token,&result,sizeof result);
    int saved=errno;
    if (rts_now(&observed)) return 23;
    alarm(0);
    if (rc!=-1 || saved!=ETIMEDOUT) return 24;
    if (release>start || start>send || send>observed) return 25;

    int n=printf("{\"schema\":2,\"origin\":\"qnx\",\"unit\":\"ns\",\"clock\":\"CLOCK_MONOTONIC\","
            "\"task\":\"no-receiver\",\"environment\":\"qnx8-x64-lab\",\"revision\":\"ipc3\","
            "\"scenario\":\"T\",\"pair\":\"T\",\"count\":1,\"period\":\"200000000\","
            "\"budget\":[\"16000000\",\"32000000\",\"8000000\",\"32000000\",\"20000000\",\"12000000\"],"
            "\"start\":\"%" PRIu64 "\",\"resolution\":\"%" PRIu64 "\",\"policy\":%d,\"priority\":%d,"
            "\"timeoutLimit\":\"%" PRIu64 "\",\"outcome\":\"ETIMEDOUT\",\"events\":["
            "[0,\"release\",\"%" PRIu64 "\"],[0,\"start\",\"%" PRIu64 "\"],"
            "[0,\"send\",\"%" PRIu64 "\"],[0,\"timeout\",\"%" PRIu64 "\"],"
            "[0,\"deadline\",\"%" PRIu64 "\"]],\"written\":5,\"dropped\":0}\n",
            release,resolution,policy,priority,timeout,release,start,send,observed,release+120*RTS_MS);
    return n<0 || fflush(stdout) || ferror(stdout) ? 26 : 0;
}
