import * as engine from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

function releaseScenes(scenes, allTextures) {
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set(allTextures.filter(Boolean));
  const skeletons = new Set();
  for (const scene of scenes) {
    scene.traverse(node => {
      if (node.geometry) geometries.add(node.geometry);
      if (node.skeleton) skeletons.add(node.skeleton);
      if (node.material) (Array.isArray(node.material) ? node.material : [node.material]).forEach(material => {
        materials.add(material);
        Object.values(material).forEach(value => { if (value?.isTexture) textures.add(value); });
      });
    });
  }
  const bitmaps = new Set([...textures].map(texture => texture.source?.data).filter(image => typeof image?.close === 'function'));
  for (const resource of [...geometries, ...materials, ...skeletons, ...textures]) resource.dispose();
  for (const bitmap of bitmaps) bitmap.close();
}

export async function loadPortrait(asset) {
  const manager = new engine.LoadingManager();
  const objectURLs = new Set();
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) throw new Error('Only embedded texture data is supported');
    objectURLs.add(url);
    return url;
  });
  let gltf, textures = [];
  try {
    gltf = await new GLTFLoader(manager).parseAsync(asset.buffer, '');
    textures = await gltf.parser.getDependencies('texture');
    if (textures.some(texture => !texture?.image) || textures.length !== (asset.json.textures || []).length) {
      throw new Error('Embedded texture did not load');
    }
    const scene = clone(gltf.scene);
    const scenes = [...gltf.scenes, scene];
    return {engine, scene, idle: gltf.animations.find(clip => clip.name === 'Idle'),
      dispose: () => releaseScenes(scenes, textures)};
  } catch (error) {
    if (gltf) releaseScenes(gltf.scenes, textures);
    throw error;
  } finally {
    for (const url of objectURLs) URL.revokeObjectURL(url);
  }
}
