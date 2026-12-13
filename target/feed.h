#ifndef RTS_FEED_H
#define RTS_FEED_H
#include "rts3.h"
/* One output writer. Read immutable rows only, after publication by the producer.
   A complete run always needs the original schema 3 document and a commit line. */
int rts_feed_row(FILE *out, const rts3_recorder *rec, unsigned job);
int rts_feed_end(FILE *out, const rts3_session *session,
                 const rts3_recorder *all, size_t count);
#endif
