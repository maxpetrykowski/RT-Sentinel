#ifndef RT_SENTINEL_V3_H
#define RT_SENTINEL_V3_H
#include <stdint.h>
#include <stddef.h>
#include <stdio.h>
#ifdef __cplusplus
extern "C" {
#endif

/* Caller-owned, one writer per recorder. All times and durations are ns. */
#define RTS3_PHASES 8u
#define RTS3_STREAMS 32u
#define RTS3_JOBS 10000u
#define RTS3_HOUR UINT64_C(3600000000000)
typedef struct {
    char name[33];
    uint64_t budget;
} rts3_phase;

typedef struct {
    char key[33], profile[33];
    unsigned count;
    uint64_t offset, period, deadline;
    unsigned phases;
    rts3_phase phase[RTS3_PHASES];
} rts3_contract;

typedef struct {
    uint64_t end[RTS3_PHASES];
    unsigned used;
} rts3_job;

typedef struct {
    char application[33], revision[33], run[33], environment[33], workload[33];
    uint64_t epoch, resolution;
} rts3_session;

typedef struct {
    rts3_contract spec;
    rts3_job *jobs;
    uint64_t epoch;
    size_t capacity;
    unsigned policy, priority, rejected;
} rts3_recorder;

enum rts3_result {
    RTS3_OK=0, RTS3_ARGUMENT=-1, RTS3_RANGE=-2, RTS3_ORDER=-3,
    RTS3_CLOCK=-4, RTS3_IO=-5, RTS3_PARTIAL=-6
};

/* Absolute monotonic epoch shared by all participating streams. */
int rts3_now(uint64_t *stamp);
int rts3_resolution(uint64_t *ns);
int rts3_validate(const rts3_contract *spec, uint64_t epoch);
int rts3_init(rts3_recorder *rec, const rts3_contract *spec, uint64_t epoch,
              rts3_job *storage, size_t capacity, unsigned policy, unsigned priority);
int rts3_release(const rts3_recorder *rec, unsigned id, uint64_t *release);
/* Phase 0 ends at observed start. End each remaining phase once, in order. */
int rts3_mark_at(rts3_recorder *rec, unsigned id, unsigned phase, uint64_t stamp);
int rts3_mark(rts3_recorder *rec, unsigned id, unsigned phase);
/* Only after all writers stop. A partial stream is exported with a nonzero result.
   Set synthetic=1 only for invented marks. Keep output private. */
int rts3_write(FILE *file, const rts3_session *session,
               const rts3_recorder *records, size_t count, int synthetic);
#ifdef __cplusplus
}
#endif
#endif
