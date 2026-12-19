# Linux x86-64 System V. rdi=uint32_t state[][3], rsi=double matrices[][32],
# rdx=count. This is the same parent-first loop and dirty policy as engine.rt.
# Four lanes keep an entire column together. Avoid FMA to preserve rounding.
.text
.macro column offset
    vbroadcastsd \offset(%rsi), %ymm4
    vbroadcastsd \offset+8(%rsi), %ymm5
    vbroadcastsd \offset+16(%rsi), %ymm6
    vmulpd %ymm0,%ymm4,%ymm4
    vmulpd %ymm1,%ymm5,%ymm5
    vmulpd %ymm2,%ymm6,%ymm6
    vaddpd %ymm5,%ymm4,%ymm4
    vaddpd %ymm6,%ymm4,%ymm4
    .if \offset == 96
        vaddpd %ymm3,%ymm4,%ymm4
    .else
        vblendpd $8,%ymm7,%ymm4,%ymm4
    .endif
    vmovupd %ymm4,128+\offset(%rsi)
.endm
.globl propagate
.type propagate,@function
propagate:
    vxorpd %ymm7,%ymm7,%ymm7
    test %rdx,%rdx
    jz .Ldone
    mov %rdi,%r8
    lea 128(%rsi),%r9
    mov 4(%rdi),%ecx
    movl $0,4(%rdi)
    mov %ecx,8(%rdi)
    test %ecx,%ecx
    jz .Lnext
    .irp off,0,32,64,96
        vmovupd \off(%rsi),%ymm0
        vmovupd %ymm0,128+\off(%rsi)
    .endr
.Lnext:
    dec %rdx
    jz .Ldone
    add $12,%rdi
    add $256,%rsi
    mov (%rdi),%eax
    lea (%rax,%rax,2),%rcx
    mov 8(%r8,%rcx,4),%ecx
    or 4(%rdi),%ecx
    movl $0,4(%rdi)
    mov %ecx,8(%rdi)
    jz .Lnext
    shl $8,%rax
    vmovupd (%r9,%rax),%ymm0
    vmovupd 32(%r9,%rax),%ymm1
    vmovupd 64(%r9,%rax),%ymm2
    vmovupd 96(%r9,%rax),%ymm3
    column 0
    column 32
    column 64
    column 96
    jmp .Lnext
.Ldone:
    vzeroupper
    ret
.size propagate, .-propagate
.section .note.GNU-stack,"",@progbits
