'use strict';

// The v2.1 geometry-only parser remains available when ES modules or textures fail.
window.PersonalWebsiteSimplePortrait = function loadSimplePortrait({json, binaryOffset, buffer}) {
  const engine = window.THREE;
  const widths = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4};
  const types = {5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array};
  const geometries = [];
  const materials = [];
  function dispose() {
    for (const resource of [...geometries, ...materials]) resource.dispose();
  }

  function attribute(index, width) {
    const spec = json.accessors[index];
    const layout = json.bufferViews[spec.bufferView];
    const Kind = types[spec.componentType];
    if (!Kind || widths[spec.type] !== width || spec.sparse) throw new Error('Unsupported basic accessor');
    if (layout.byteStride && layout.byteStride !== Kind.BYTES_PER_ELEMENT * width) throw new Error('Interleaved buffer');
    const data = new Kind(buffer, binaryOffset + (layout.byteOffset || 0) + (spec.byteOffset || 0), spec.count * width);
    return new engine.BufferAttribute(data, width, Boolean(spec.normalized));
  }

  function primitive(spec) {
    if (spec.mode !== undefined && spec.mode !== 4) throw new Error('Unsupported basic topology');
    const geometry = new engine.BufferGeometry();
    geometries.push(geometry);
    geometry.setAttribute('position', attribute(spec.attributes.POSITION, 3));
    if (spec.indices !== undefined) geometry.setIndex(attribute(spec.indices, 1));
    if (spec.attributes.NORMAL !== undefined) geometry.setAttribute('normal', attribute(spec.attributes.NORMAL, 3));
    else geometry.computeVertexNormals();
    const base = json.materials?.[spec.material]?.pbrMetallicRoughness?.baseColorFactor || [0.65, 0.67, 0.72, 1];
    const material = new engine.MeshStandardMaterial({color: new engine.Color().fromArray(base), roughness: 0.75, metalness: 0.12});
    materials.push(material);
    return new engine.Mesh(geometry, material);
  }

  function node(index) {
    const spec = json.nodes[index], group = new engine.Group();
    if (spec.matrix) group.applyMatrix4(new engine.Matrix4().fromArray(spec.matrix));
    else {
      if (spec.translation) group.position.fromArray(spec.translation);
      if (spec.rotation) group.quaternion.fromArray(spec.rotation);
      if (spec.scale) group.scale.fromArray(spec.scale);
    }
    if (spec.mesh !== undefined) json.meshes[spec.mesh].primitives.forEach(item => group.add(primitive(item)));
    for (const child of spec.children || []) group.add(node(child));
    return group;
  }

  try {
    const scene = new engine.Group();
    for (const index of json.scenes[json.scene || 0].nodes) scene.add(node(index));
    if (!geometries.length) throw new Error('No basic mesh');
    return {engine, scene, dispose};
  } catch (error) {
    dispose();
    throw error;
  }
};
