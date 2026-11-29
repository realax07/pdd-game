extends RefCounted

const PaintShader := preload("res://cars/paint.gdshader")
const CARS := {
	"sedan": preload("res://cars/sedan.glb"),
	"hatch": preload("res://cars/hatch.glb"),
	"crossover": preload("res://cars/crossover.glb"),
}

func create(model: String, color: Color) -> Node3D:
	var asset: PackedScene = CARS.get(model, CARS.hatch)
	var car := asset.instantiate() as Node3D
	var body := car.get_node("Paint") as MeshInstance3D
	var source := body.get_active_material(0) as StandardMaterial3D
	var paint := ShaderMaterial.new()
	paint.shader = PaintShader
	paint.set_shader_parameter("body_texture", source.albedo_texture)
	paint.set_shader_parameter("paint_mask", source.ao_texture)
	paint.set_shader_parameter("body_color", color)
	body.set_surface_override_material(0, paint)
	car.set_meta("paint", paint)
	var front := car.get_node("FrontWheelLeft") as Node3D
	var rear := car.get_node("WheelLeft") as Node3D
	car.set_meta("wheelbase", front.position.z - rear.position.z)
	return car
