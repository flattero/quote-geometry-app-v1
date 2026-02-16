// main.js - client-side logic for Quote Geometry

// Import CSS2DRenderer from Three.js examples. The CDN path includes the
// version of Three.js used in index.html. Using the module version here
// allows us to create text labels attached to 3D objects.
import { CSS2DRenderer, CSS2DObject } from 'https://cdn.jsdelivr.net/npm/three@0.156.1/examples/jsm/renderers/CSS2DRenderer.js';

// THREE is loaded globally via the script tag in index.html. In ESM modules
// the global is not automatically imported, so reference it from the window.
const THREE = window.THREE;

// Event listener for the Generate button
document.getElementById('generateBtn').addEventListener('click', async () => {
  const quote1 = document.getElementById('quote1').value.trim();
  const quote2 = document.getElementById('quote2').value.trim();
  const loading = document.getElementById('loading');
  const errorEl = document.getElementById('error');
  const vizContainer = document.getElementById('visualization');

  errorEl.textContent = '';
  errorEl.classList.add('hidden');
  vizContainer.innerHTML = '';

  // At least one quote is required.
  if (!quote1 && !quote2) {
    errorEl.textContent = 'Please enter at least one quote.';
    errorEl.classList.remove('hidden');
    return;
  }
  // Show loading indicator
  loading.classList.remove('hidden');

  try {
    const payload = { quotes: [] };
    if (quote1) payload.quotes.push(quote1);
    if (quote2) payload.quotes.push(quote2);
    const response = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await response.json();
    loading.classList.add('hidden');
    if (!response.ok) {
      errorEl.textContent = data.error || 'An error occurred.';
      errorEl.classList.remove('hidden');
      return;
    }
    // Create a visualization for each result.
    for (const result of data.results) {
      const div = document.createElement('div');
      div.className = 'viz-item';
      vizContainer.appendChild(div);
      if (result.analysis) {
        createVisualization(div, result.analysis, result.quote);
      } else {
        div.textContent = result.error || 'Analysis failed.';
        div.style.color = '#ff6666';
        div.style.padding = '10px';
      }
    }
  } catch (err) {
    loading.classList.add('hidden');
    errorEl.textContent = 'Failed to connect to the server.';
    errorEl.classList.remove('hidden');
    console.error(err);
  }
});

/**
 * Creates a Three.js visualization for a quote analysis and attaches it to a
 * container element. The visualization uses the following mapping:
 * - Sentiment (0–1) → color (blue to red gradient)
 * - Intensity (0–1) → sphere size
 * - Complexity (0–1) → number of particles
 * - Agency (0–1) → rotation speed
 * - Themes (array) → floating labels around the sphere
 *
 * @param {HTMLElement} container The DOM element to host the visualization
 * @param {object} analysis The analysis object containing sentiment, intensity,
 *   complexity, agency, and themes
 * @param {string} quote The original quote (used for tooltip or other context)
 */
function createVisualization(container, analysis, quote) {
  const { sentiment, intensity, complexity, agency, themes } = analysis;

  // Scene setup
  const scene = new THREE.Scene();
  const width = container.clientWidth;
  const height = container.clientHeight;
  const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1000);
  camera.position.set(0, 0, 10);
  // Ambient and point lights
  const ambient = new THREE.AmbientLight(0xffffff, 0.4);
  scene.add(ambient);
  const point = new THREE.PointLight(0xffffff, 0.6);
  point.position.set(10, 10, 10);
  scene.add(point);

  // Renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setSize(width, height);
  renderer.setClearColor(0x000000, 1);
  container.appendChild(renderer.domElement);

  // Label renderer for text sprites
  const labelRenderer = new CSS2DRenderer();
  labelRenderer.setSize(width, height);
  labelRenderer.domElement.style.position = 'absolute';
  labelRenderer.domElement.style.top = '0px';
  labelRenderer.domElement.style.left = '0px';
  labelRenderer.domElement.style.pointerEvents = 'none';
  container.appendChild(labelRenderer.domElement);

  // Mapping functions
  // Sentiment: 0 (blue) to 1 (red)
  const blue = new THREE.Color(0x0000ff);
  const red = new THREE.Color(0xff0000);
  const sphereColor = blue.clone().lerp(red, clamp(sentiment, 0, 1));
  // Intensity: base radius 1 + factor
  const radius = 1 + clamp(intensity, 0, 1) * 1.5;
  // Complexity: number of particles (100 to 500)
  const particleCount = Math.floor(100 + clamp(complexity, 0, 1) * 400);
  // Agency: rotation speed (0.005 to 0.05 radians per frame)
  const rotationSpeed = 0.005 + clamp(agency, 0, 1) * 0.045;

  // Create sphere
  const sphereGeom = new THREE.SphereGeometry(radius, 32, 32);
  const sphereMat = new THREE.MeshStandardMaterial({ color: sphereColor });
  const sphere = new THREE.Mesh(sphereGeom, sphereMat);
  scene.add(sphere);

  // Particles
  const particleGeom = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  // Distribute particles randomly within a radius slightly larger than the sphere
  const particleRadius = radius + 1.5;
  for (let i = 0; i < particleCount; i++) {
    const phi = Math.acos(2 * Math.random() - 1);
    const theta = 2 * Math.PI * Math.random();
    const r = particleRadius * Math.cbrt(Math.random());
    const x = r * Math.sin(phi) * Math.cos(theta);
    const y = r * Math.sin(phi) * Math.sin(theta);
    const z = r * Math.cos(phi);
    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
  }
  particleGeom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.03 });
  const particles = new THREE.Points(particleGeom, particleMat);
  scene.add(particles);

  // Create labels for themes
  if (Array.isArray(themes)) {
    const labelGroup = new THREE.Group();
    const labelRadius = radius + 2.5;
    const count = themes.length;
    themes.forEach((theme, idx) => {
      const div = document.createElement('div');
      div.className = 'label';
      div.textContent = theme;
      const labelObject = new CSS2DObject(div);
      // Position labels evenly around the sphere
      const angle = (idx / count) * Math.PI * 2;
      const x = labelRadius * Math.cos(angle);
      const y = 0; // align horizontally
      const z = labelRadius * Math.sin(angle);
      labelObject.position.set(x, y, z);
      labelGroup.add(labelObject);
    });
    scene.add(labelGroup);
    // Attach the labels to the sphere so they rotate together
    sphere.add(labelGroup);
  }

  // Animation loop
  function animate() {
    requestAnimationFrame(animate);
    sphere.rotation.y += rotationSpeed;
    particles.rotation.y += rotationSpeed * 0.5;
    renderer.render(scene, camera);
    labelRenderer.render(scene, camera);
  }
  animate();
}

// Utility: clamp a number between min and max.
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}