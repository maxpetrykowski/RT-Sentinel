#include "feed.h"
#include <inttypes.h>

int rts_feed_row(FILE *out, const rts3_recorder *r, unsigned id) {
    uint64_t release;
    if (!out || rts3_release(r,id,&release) ||
        r->jobs[id].used!=r->spec.phases || rts3_validate(&r->spec,r->epoch))
        return RTS3_ARGUMENT;
    if (fprintf(out,"J %s %u %u %" PRIu64 " %" PRIu64,
                r->spec.key,id,r->spec.count,release,r->spec.deadline)<0) return RTS3_IO;
    for (unsigned k=0;k<r->spec.phases;k++) {
        if (fprintf(out," %s %" PRIu64 " %" PRIu64,r->spec.phase[k].name,
                    r->spec.phase[k].budget,r->jobs[id].end[k])<0) return RTS3_IO;
    }
    return fputc('\n',out)==EOF || fflush(out) ? RTS3_IO : RTS3_OK;
}
int rts_feed_end(FILE *out,const rts3_session *m,const rts3_recorder *r,size_t n) {
    if (!out || fputs("F ",out)==EOF) return RTS3_IO;
    int rc=rts3_write(out,m,r,n,0);
    if (rc) return rc;
    return fputs("Z\n",out)==EOF || fflush(out) ? RTS3_IO : RTS3_OK;
}
