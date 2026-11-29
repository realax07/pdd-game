shader_type spatial;

uniform sampler2D body_texture : source_color, filter_linear_mipmap_anisotropic;
uniform sampler2D paint_mask : filter_linear_mipmap;
uniform vec4 body_color : source_color = vec4(1.0);

void fragment() {
	vec3 base = texture(body_texture, UV).rgb;
	float painted = texture(paint_mask, UV).r;
	ALBEDO = base * mix(vec3(1.0), body_color.rgb, painted);
	ROUGHNESS = mix(0.59, 0.35, painted);
	METALLIC = mix(0.08, 0.22, painted);
	CLEARCOAT = painted * 0.45;
	CLEARCOAT_ROUGHNESS = 0.36;
}
