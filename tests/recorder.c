/* Boundary tests of the actual serializer on QNX. Invented values only. */
#include "../target/capture.h"
#include <string.h>
#include <stdlib.h>

#define CHECK(x) do { if (!(x)) return __LINE__; } while(0)
static const uint64_t origin=UINT64_C(13000000000000000000);
static const uint64_t ms=RTS_MS;

static int exercise(int fixed) {
    rts_buffer bad={0}, good={0};
    FILE *stream=tmpfile();
    CHECK(stream);
    CHECK(rts_mark(NULL,0,START,1)<0);
    CHECK(rts_mark(&bad,RTS_MAX_JOBS,START,1)<0);
    CHECK(rts_mark(&bad,0,EVENT_COUNT,1)<0);
    CHECK(rts_mark(&bad,0,(enum rts_event)-1,1)<0);
    CHECK(rts_mark(&bad,0,START,1)==0);
    CHECK(rts_mark(&bad,0,START,2)<0 && bad.rows[0].t[START]==1);
    CHECK(bad.errors==4);
    CHECK(rts_write(stream,&bad,'Q','Q',origin,1,10,1)<0);
    CHECK(rts_write(stream,&good,'Q','Q',origin,1,10,1)<0);
    for(unsigned i=0;i<RTS_MAX_JOBS;i++) {
        uint64_t r=origin+200*ms*i;
        int gate=i==2 && !fixed;
        uint64_t received=r+(gate?151:5)*ms;
        uint64_t finish=received+7*ms;
        if(i<2)finish=r+120*ms+(i==1 && !fixed?1u:0u);
        uint64_t stamps[]={r,r+ms,r+3*ms,received,received+4*ms,received+5*ms,
                           finish,r+120*ms};
        good.receive_intent[i]=gate?r+150*ms:r-ms;
        for(unsigned k=0;k<EVENT_COUNT;k++)
            CHECK(rts_mark(&good,i,(enum rts_event)k,stamps[k])==0);
    }
    good.receive_intent[0]=origin+6*ms;
    CHECK(rts_write(stream,&good,'Q','Q',origin,1,10,1)<0);
    CHECK(ftell(stream)==0);
    good.receive_intent[0]=origin-ms;
    CHECK(rts_write(stream,&good,fixed?'F':'Q','Q',origin,1,10,1)==0);
    CHECK(fseek(stream,0,SEEK_SET)==0);
    /* The production writer always reports the QNX device as origin.
       Stamp our invented records synthetic before emitting any bytes. */
    char line[1024];
    CHECK(fgets(line,sizeof line,stream));
    char *label=strstr(line,"\"origin\":\"qnx\"");
    CHECK(label);
    *label=0;
    CHECK(printf("%s\"origin\":\"synthetic\"%s",line,label+strlen("\"origin\":\"qnx\""))>0);
    while(fgets(line,sizeof line,stream))CHECK(fputs(line,stdout)>=0);
    CHECK(feof(stream) && !ferror(stream));
    CHECK(fclose(stream)==0 && fflush(stdout)==0 && !ferror(stdout));
    return 0;
}
int main(int argc,char **argv) {
    if(argc!=2 || (strcmp(argv[1],"Q") && strcmp(argv[1],"F")))return 2;
    return exercise(argv[1][0]=='F');
}
