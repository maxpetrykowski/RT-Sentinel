#ifndef RTS_CAPTURE_H
#define RTS_CAPTURE_H
#include <stdint.h>
#include <stdio.h>

#define RTS_MAX_JOBS 24u
#define RTS_MS UINT64_C(1000000)
enum rts_event { RELEASE, START, SEND, RECEIVE, PROCESSED, REPLY, RETURNED, DEADLINE, EVENT_COUNT };
typedef struct { uint64_t t[EVENT_COUNT]; unsigned seen; } rts_row;
typedef struct {
    rts_row rows[RTS_MAX_JOBS];
    uint64_t receive_intent[RTS_MAX_JOBS]; /* separate from the additive intervals */
    unsigned errors;
} rts_buffer;

/* Single recorder. Server marks are delivered by value in the reply. */
int rts_now(uint64_t *ns);
int rts_mark(rts_buffer *b, unsigned id, enum rts_event e, uint64_t ns);
int rts_write(FILE *out, const rts_buffer *b, char scenario, char pair, uint64_t origin,
              int policy, int priority, uint64_t resolution);
#endif
