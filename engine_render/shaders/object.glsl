// What differs between objects: `ObjectParams`.

layout(std140, binding = 1) uniform Object {
    mat4 model;
    vec3 tint;
    float metallic;
    vec3 emissive;
    float roughness;
} object;
