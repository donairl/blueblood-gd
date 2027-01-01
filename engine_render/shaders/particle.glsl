// What the particles of one emitter share: `ParticleParams`.

layout(std140, binding = 5) uniform Particles {
    mat4 model;
    vec3 spread; // half the size of the box they start in
    float life;  // in seconds
    vec3 velocity;
    float scatter; // the most that is added to it, in any direction
    vec3 color; // the light they give off, or the share they scatter
    float size; // the radius of the largest
    float rise; // upward acceleration
    float drag; // the share of their speed they lose each second, at first
    float phase; // how far particle 0 is through its life, from 0 to 1
    float pixel; // the height of one, when the picture is 2 high
    uint generation; // how many lives particle 0 has had
    uint seed;
    int count;
    int glows;
    float apart; // the share of a life between the first and the last to leave: 0 for a burst
    float opacity;
} particles;
