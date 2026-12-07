extends RefCounted

const Props = preload("res://landscape/props.glb")
const UrbanBuildings = preload("res://generated/urban-buildings.glb")
const CELL_SIZE := 145.0

static func populate(city: Node3D) -> void:
	var meshes := {}
	for source in [Props, UrbanBuildings]:
		var models: Node = source.instantiate()
		for model: MeshInstance3D in models.find_children("*", "MeshInstance3D", true, false):
			meshes[String(model.name)] = model.mesh
		models.free()

	var rows: Array = JSON.parse_string(FileAccess.get_file_as_string("res://generated/landscape.json"))
	var groups := {}
	for row: Array in rows:
		var cell := Vector2i(floori(row[1] / CELL_SIZE), floori(row[3] / CELL_SIZE))
		var key := [cell, row[0]]
		if not groups.has(key):
			groups[key] = []
		groups[key].append(row)

	for key: Array in groups:
		var cell: Vector2i = key[0]
		var center := Vector3((cell.x + 0.5) * CELL_SIZE, 0.0, (cell.y + 0.5) * CELL_SIZE)
		var model: String = key[1]
		var instances: Array = groups[key]
		var mesh := MultiMesh.new()
		mesh.transform_format = MultiMesh.TRANSFORM_3D
		mesh.mesh = meshes[model]
		mesh.instance_count = instances.size()
		for i in instances.size():
			var row: Array = instances[i]
			var origin := Vector3(row[1], row[2], row[3])
			var basis := Basis.from_scale(Vector3(row[5], row[6], row[7])).rotated(Vector3.UP, row[4])
			mesh.set_instance_transform(i, Transform3D(basis, origin - center))
		var batch := MultiMeshInstance3D.new()
		batch.multimesh = mesh
		batch.position = center
		if model == "Grass" or model.begins_with("Flowers"):
			batch.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			batch.visibility_range_end = 165.0
		city.add_child(batch)
