// Identical binary protocol to driver.rt. The timed kernel lives in world.S.
#include <stdio.h>
#include <stdint.h>
#include <time.h>
enum { N=2562 };
static uint32_t meta[N][3];
static double matrices[N][32];
extern void propagate(uint32_t (*)[3], double (*)[32], size_t);

static uint64_t nanos(void) {
    struct timespec t;
    clock_gettime(CLOCK_MONOTONIC, &t);
    return 1000000000ULL*t.tv_sec + t.tv_nsec;
}
int main(void) {
    if (!fread(meta,sizeof meta,1,stdin) || !fread(matrices,sizeof matrices,1,stdin)) return 1;
    for (unsigned trial=0;trial<25;trial++) {
        uint64_t start=nanos();
        for(unsigned i=0;i<256;i++){
            meta[0][1]=1;
            propagate(meta,matrices,N);
        }
        uint64_t ns=nanos()-start;
        fwrite(&ns,8,1,stdout);
    }
    fwrite(matrices,sizeof matrices,1,stdout);
    fwrite(meta,sizeof meta,1,stdout);
    return 0;
}
