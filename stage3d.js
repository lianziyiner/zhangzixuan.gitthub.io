'use strict';

(function () {
  const dialog = document.querySelector('#employee-dialog');
  if (!dialog) return;
  const scriptBase = document.currentScript.src;
  const content = dialog.querySelector('[data-employee-content]');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let active = null;
  let fullModule;
  let basicScripts;

  function classic(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL(path, scriptBase).href;
      script.onload = resolve;
      script.onerror = () => { script.remove(); reject(new Error('Could not load local 3D fallback')); };
      document.head.append(script);
    });
  }

  function decode(buffer) {
    const view = new DataView(buffer);
    if (buffer.byteLength < 28 || buffer.byteLength > 5000000 ||
        view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2 ||
        view.getUint32(8, true) !== buffer.byteLength) throw new Error('Invalid GLB header');
    const size = view.getUint32(12, true);
    const offset = 20 + size;
    if (size % 4 || offset + 8 > buffer.byteLength || view.getUint32(16, true) !== 0x4e4f534a ||
        view.getUint32(offset + 4, true) !== 0x004e4942 ||
        offset + 8 + view.getUint32(offset, true) !== buffer.byteLength) throw new Error('Invalid GLB chunks');
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, size)));
    const pending = [json];
    while (pending.length) {
      const value = pending.pop();
      if (value && typeof value === 'object') {
        if (Object.hasOwn ? Object.hasOwn(value, 'uri') : Object.prototype.hasOwnProperty.call(value, 'uri')) {
          throw new Error('External GLB asset');
        }
        for (const child of Object.values(value)) if (child && typeof child === 'object') pending.push(child);
      }
    }
    return {json, binaryOffset: offset + 8, buffer};
  }

  function present(stage, artifact, mode) {
    const {engine, scene: model, idle, dispose: releaseAsset} = artifact;
    const panel = stage.querySelector('.stage-media');
    const flat = panel.firstElementChild;
    const canvas = document.createElement('canvas');
    canvas.className = 'stage-canvas';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', stage.dataset.name + '的三维立绘');
    let renderer, context, mixer, observer, frame = 0, last = 0, disposed = false, drawable = true;

    function stop() {
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
    }

    function dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      observer?.disconnect();
      window.removeEventListener('resize', fit);
      document.removeEventListener('visibilitychange', refresh);
      if (motion.removeEventListener) motion.removeEventListener('change', refresh);
      else motion.removeListener(refresh);
      canvas.removeEventListener('webglcontextlost', dispose);
      if (mixer) {
        mixer.stopAllAction();
        mixer.uncacheRoot(model);
      }
      releaseAsset();
      if (renderer) {
        renderer.dispose();
        renderer.forceContextLoss();
      } else context?.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
      flat.hidden = false;
      stage.dataset.renderMode = 'two-d';
    }

    const camera = new engine.PerspectiveCamera(33, 1, 0.1, 40);
    const world = new engine.Scene();
    function visible() {
      return !disposed && drawable && dialog.open && stage.isConnected && !document.hidden;
    }

    function draw(time) {
      frame = 0;
      if (!visible()) { last = 0; return; }
      try {
        if (mixer && !motion.matches) {
          if (last) mixer.update(Math.min((time - last) / 1000, 0.08));
          last = time;
        }
        renderer.render(world, camera);
        if (mixer && !motion.matches) frame = requestAnimationFrame(draw);
      } catch {
        dispose();
      }
    }

    function refresh() {
      stop();
      if (visible()) draw(performance.now());
    }

    function fit() {
      const width = panel.clientWidth;
      drawable = width > 0;
      if (drawable) {
        const height = Math.round(width * 1.08);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
      }
      refresh();
    }

    try {
      const attrs = {alpha: true, antialias: true};
      context = canvas.getContext('webgl2', attrs) || canvas.getContext('webgl', attrs);
      if (!context) throw new Error('WebGL unavailable');
      renderer = new engine.WebGLRenderer({canvas, context, ...attrs});
      renderer.outputColorSpace = engine.SRGBColorSpace;
      renderer.toneMapping = engine.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      model.updateMatrixWorld(true);
      const bounds = new engine.Box3().setFromObject(model, true);
      const sphere = bounds.getBoundingSphere(new engine.Sphere());
      if (!(sphere.radius > 0 && Number.isFinite(sphere.radius))) throw new Error('Empty portrait bounds');
      const centered = new engine.Group();
      const pivot = new engine.Group();
      centered.position.copy(sphere.center).negate();
      centered.add(model);
      pivot.add(centered);
      pivot.scale.setScalar(1.14 / sphere.radius);
      pivot.rotation.y = 0.15;
      world.add(pivot, new engine.HemisphereLight(0xd6e9ff, 0x725647, 1.9));
      const key = new engine.DirectionalLight(0xffecd3, 2.5);
      const rim = new engine.DirectionalLight(0x92c7ff, 1.15);
      key.position.set(-2, 3, 5);
      rim.position.set(2, 1, -4);
      world.add(key, rim);
      camera.position.set(0, 0.04, 4.25);
      if (idle) {
        mixer = new engine.AnimationMixer(model);
        mixer.clipAction(idle).play();
        mixer.update(0);
      }

      flat.hidden = true;
      panel.append(canvas);
      stage.dataset.renderMode = mode;
      canvas.addEventListener('webglcontextlost', dispose);
      document.addEventListener('visibilitychange', refresh);
      if (motion.addEventListener) motion.addEventListener('change', refresh);
      else motion.addListener(refresh);
      if ('ResizeObserver' in window) {
        observer = new ResizeObserver(fit);
        observer.observe(panel);
      } else window.addEventListener('resize', fit);
      fit();
      if (disposed) throw new Error('3D first frame failed');
      return dispose;
    } catch (error) {
      dispose();
      throw error;
    }
  }

  function cancel() {
    if (!active) return;
    const task = active;
    active = null;
    task.controller.abort();
    task.dispose?.();
  }

  async function mount(task) {
    const {stage, controller} = task;
    const current = () => active === task && dialog.open && stage.isConnected;
    if ((!window.WebGL2RenderingContext && !window.WebGLRenderingContext) || location.protocol === 'file:') return;
    let asset;
    try {
      const url = new URL(stage.dataset.model3d, document.baseURI);
      if (url.origin !== location.origin) return;
      const response = await fetch(url, {signal: controller.signal, redirect: 'error'});
      if (!response.ok) return;
      asset = decode(await response.arrayBuffer());
    } catch { return; }
    if (!current()) return;

    if (window.HTMLScriptElement?.supports?.('importmap')) {
      try {
        fullModule ||= import(new URL('stage-gltf.js', scriptBase).href);
        const module = await fullModule;
        if (!current()) return;
        const artifact = await module.loadPortrait(asset);
        if (!current()) { artifact.dispose(); return; }
        task.dispose = present(stage, artifact, 'gltf');
        return;
      } catch { /* Try geometry only. The image stays available. */ }
    }
    if (!current()) return;
    try {
      basicScripts ||= classic('assets/vendor/three/three.min.js').then(() => classic('stage-simple.js'));
      await basicScripts;
      if (!current()) return;
      const artifact = window.PersonalWebsiteSimplePortrait(asset);
      task.dispose = present(stage, artifact, 'simple');
    } catch { /* Leave the 2D portrait visible. */ }
  }

  function check() {
    const stage = dialog.open && content.querySelector('[data-model3d]');
    if (stage && active?.stage === stage) return;
    cancel();
    if (!stage) return;
    stage.dataset.renderMode = 'two-d';
    active = {stage, controller: new AbortController()};
    void mount(active);
  }

  const observer = new MutationObserver(check);
  observer.observe(dialog, {attributes: true, attributeFilter: ['open']});
  observer.observe(content, {childList: true});
  dialog.addEventListener('close', check);
  window.addEventListener('pagehide', cancel);
  window.addEventListener('pageshow', check);
  check();
})();
