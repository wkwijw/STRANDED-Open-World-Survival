import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const $ = (id) => document.getElementById(id);

const ui = {
  game: $('game'),
  loading: $('loading-screen'),
  toast: $('toast'),
  hint: $('center-hint'),
  clock: $('clock'),
  mission: $('mission-text'),
  inventory: $('inventory-list'),
  tool: $('tool-line'),
  health: $('health-fill'),
  hunger: $('hunger-fill'),
  thirst: $('thirst-fill'),
  stamina: $('stamina-fill')
};

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9bc8cb);
scene.fog = new THREE.Fog(0x9bc8cb, 95, 230);

const camera = new THREE.PerspectiveCamera(
  66,
  window.innerWidth / window.innerHeight,
  0.1,
  500
);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: 'high-performance'
});

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

ui.game.appendChild(renderer.domElement);

const clock = new THREE.Clock();
const WORLD_RADIUS = 96;

const player = {
  position: new THREE.Vector3(0, 0, 0),
  yaw: 0,
  verticalVelocity: 0,
  grounded: true,
  moving: false,
  group: null,
  stamina: 100,
  health: 100,
  hunger: 100,
  thirst: 100,
  inventory: {
    wood: 0,
    stone: 0,
    berries: 0
  },
  tool: 'none',
  collected: new Set(),
  builtShelter: false
};

const keys = Object.create(null);

const joystick = {
  x: 0,
  y: 0,
  pointer: null
};

const resources = [];
const animals = [];

let cameraMode = 'back';
let elapsed = 0;
let dayTime = 8 / 24;
let raining = false;
let rainTimer = 0;
let toastTimer = 0;
let shelterMesh = null;
let rainPoints = null;
let rainGeometry = null;
let walkPhase = 0;
let gamePaused = false;
let runHeld = false;

const hemiLight = new THREE.HemisphereLight(
  0xc9e9ee,
  0x32452e,
  1.05
);

scene.add(hemiLight);

const sun = new THREE.DirectionalLight(0xffe3b0, 2.0);

sun.position.set(-55, 85, 35);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -90;
sun.shadow.camera.right = 90;
sun.shadow.camera.top = 90;
sun.shadow.camera.bottom = -90;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 220;

scene.add(sun);

function terrainHeight(x, z) {
  const r = Math.sqrt(x * x + z * z) / WORLD_RADIUS;

  if (r >= 1) {
    return -1.2;
  }

  const broad = (1 - r * r) * 15;

  const hills =
    Math.sin(x * 0.075) * Math.cos(z * 0.063) * 1.3 +
    Math.sin((x + z) * 0.12) * 0.55;

  return Math.max(-0.35, broad + hills);
}

function seededRandom(seed) {
  let value = seed >>> 0;

  return () => {
    value = (value * 1664525 + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

const random = seededRandom(20261207);

const randRange = (min, max) => {
  return min + (max - min) * random();
};

function showToast(message) {
  ui.toast.textContent = message;
  ui.toast.classList.add('show');
  toastTimer = 2.4;
}

function makeTerrain() {
  const segments = 150;
  const size = WORLD_RADIUS * 2.5;

  const positions = [];
  const colors = [];
  const indices = [];

  const color = new THREE.Color();

  for (let iz = 0; iz <= segments; iz++) {
    for (let ix = 0; ix <= segments; ix++) {
      const x = (ix / segments - 0.5) * size;
      const z = (iz / segments - 0.5) * size;

      const y = terrainHeight(x, z);

      positions.push(x, y, z);

      if (y < 1.1) {
        color.setHex(0xc8b786);
      } else if (y < 4.5) {
        color.setHex(0x648e54);
      } else if (y < 10) {
        color.setHex(0x3d7448);
      } else {
        color.setHex(0x62745b);
      }

      const variation = 0.92 + random() * 0.13;

      colors.push(
        color.r * variation,
        color.g * variation,
        color.b * variation
      );

      if (ix < segments && iz < segments) {
        const a = iz * (segments + 1) + ix;
        const b = a + 1;
        const c = a + segments + 1;
        const d = c + 1;

        indices.push(a, c, b, b, c, d);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();

  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3)
  );

  geometry.setAttribute(
    'color',
    new THREE.Float32BufferAttribute(colors, 3)
  );

  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const terrain = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 1
    })
  );

  terrain.receiveShadow = true;
  scene.add(terrain);

  const sea = new THREE.Mesh(
    new THREE.CircleGeometry(265, 100),
    new THREE.MeshStandardMaterial({
      color: 0x368d9b,
      roughness: 0.28,
      metalness: 0.08,
      transparent: true,
      opacity: 0.94
    })
  );

  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.55;
  scene.add(sea);

  const beach = new THREE.Mesh(
    new THREE.CircleGeometry(101, 100),
    new THREE.MeshStandardMaterial({
      color: 0xd7c28d,
      roughness: 1
    })
  );

  beach.rotation.x = -Math.PI / 2;
  beach.position.y = -0.42;
  scene.add(beach);
}

function addInstancedNature() {
  const trunkGeo = new THREE.CylinderGeometry(
    0.25,
    0.38,
    3.2,
    6
  );

  const leafGeo = new THREE.ConeGeometry(
    2.1,
    5.2,
    7
  );

  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x725039,
    roughness: 1
  });

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x2d6842,
    roughness: 1
  });

  const trunks = new THREE.InstancedMesh(
    trunkGeo,
    trunkMat,
    230
  );

  const leaves = new THREE.InstancedMesh(
    leafGeo,
    leafMat,
    230
  );

  trunks.castShadow = true;
  leaves.castShadow = true;
  leaves.receiveShadow = true;

  const dummy = new THREE.Object3D();

  let count = 0;

  for (let i = 0; i < 230; i++) {
    const x = randRange(-83, 83);
    const z = randRange(-83, 83);

    if (Math.hypot(x, z) > 83) {
      continue;
    }

    if (Math.hypot(x + 13, z + 9) < 13) {
      continue;
    }

    const y = terrainHeight(x, z);

    if (y < 1.5) {
      continue;
    }

    const scale = randRange(0.72, 1.35);

    dummy.position.set(
      x,
      y + 1.6 * scale,
      z
    );

    dummy.rotation.set(
      0,
      randRange(0, Math.PI * 2),
      0
    );

    dummy.scale.setScalar(scale);
    dummy.updateMatrix();

    trunks.setMatrixAt(count, dummy.matrix);

    dummy.position.set(
      x,
      y + 4.6 * scale,
      z
    );

    dummy.scale.setScalar(scale);
    dummy.updateMatrix();

    leaves.setMatrixAt(count, dummy.matrix);

    count++;
  }

  trunks.count = count;
  leaves.count = count;

  scene.add(trunks, leaves);

  const rockGeo = new THREE.DodecahedronGeometry(1.4, 0);

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0x777d78,
    roughness: 1
  });

  const rocks = new THREE.InstancedMesh(
    rockGeo,
    rockMat,
    95
  );

  rocks.castShadow = true;
  rocks.receiveShadow = true;

  let rockCount = 0;

  for (let i = 0; i < 95; i++) {
    const x = randRange(-88, 88);
    const z = randRange(-88, 88);

    if (Math.hypot(x, z) > 87) {
      continue;
    }

    const y = terrainHeight(x, z);

    if (y < 0.8) {
      continue;
    }

    dummy.position.set(x, y + 0.55, z);

    dummy.rotation.set(
      randRange(0, 1),
      randRange(0, Math.PI),
      randRange(0, 1)
    );

    const s = randRange(0.55, 1.15);

    dummy.scale.set(
      s,
      s * randRange(0.65, 1.1),
      s
    );

    dummy.updateMatrix();

    rocks.setMatrixAt(rockCount++, dummy.matrix);
  }

  rocks.count = rockCount;

  scene.add(rocks);
}

function makeResource(id, kind, x, z) {
  const y = terrainHeight(x, z);

  const colors = {
    wood: 0xb6814e,
    stone: 0xaeb9b7,
    berries: 0xe45b68
  };

  let geometry;

  if (kind === 'wood') {
    geometry = new THREE.CylinderGeometry(
      0.18,
      0.22,
      1.35,
      7
    );
  } else if (kind === 'stone') {
    geometry = new THREE.DodecahedronGeometry(0.58, 0);
  } else {
    geometry = new THREE.SphereGeometry(0.45, 9, 7);
  }

  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({
      color: colors[kind],
      roughness: 0.72,
      emissive: colors[kind],
      emissiveIntensity: 0.08
    })
  );

  mesh.position.set(
    x,
    y + (kind === 'wood' ? 0.55 : 0.48),
    z
  );

  mesh.rotation.z = kind === 'wood' ? Math.PI / 2 : 0;
  mesh.castShadow = true;
  mesh.userData.resourceId = id;

  scene.add(mesh);

  resources.push({
    id,
    kind,
    mesh,
    active: true,
    baseY: mesh.position.y,
    phase: randRange(0, 6)
  });
}

function scatterResources() {
  let id = 0;

  const kinds = [
    'wood',
    'wood',
    'stone',
    'berries'
  ];

  for (let i = 0; i < 54; i++) {
    const angle = randRange(0, Math.PI * 2);
    const radius = randRange(15, 82);

    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;

    if (terrainHeight(x, z) < 1.1) {
      continue;
    }

    makeResource(
      `resource-${id++}`,
      kinds[Math.floor(random() * kinds.length)],
      x,
      z
    );
  }
}

function makeLandmarks() {
  // The old stone lookout.

  const x = 7;
  const z = -63;
  const y = terrainHeight(x, z);

  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(2.6, 3.4, 5.5, 8),
    new THREE.MeshStandardMaterial({
      color: 0x77766d,
      roughness: 1
    })
  );

  base.position.set(x, y + 2.7, z);
  base.castShadow = true;
  base.receiveShadow = true;
  scene.add(base);

  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(3.4, 2.7, 0.7, 8),
    new THREE.MeshStandardMaterial({
      color: 0x9a8f78,
      roughness: 1
    })
  );

  top.position.set(x, y + 5.8, z);
  scene.add(top);

  const beacon = new THREE.PointLight(
    0xffc36b,
    1.3,
    18
  );

  beacon.position.set(x, y + 7.2, z);
  scene.add(beacon);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.65),
    new THREE.MeshStandardMaterial({
      color: 0xffc36b,
      emissive: 0x9b4f12,
      emissiveIntensity: 1.2
    })
  );

  crystal.position.copy(beacon.position);
  scene.add(crystal);

  // A cave entrance landmark.

  const cx = -48;
  const cz = 19;
  const cy = terrainHeight(cx, cz);

  const archMat = new THREE.MeshStandardMaterial({
    color: 0x555d58,
    roughness: 1
  });

  const left = new THREE.Mesh(
    new THREE.DodecahedronGeometry(3, 1),
    archMat
  );

  left.scale.set(0.75, 1.4, 1);
  left.position.set(cx - 2.1, cy + 1.9, cz);
  scene.add(left);

  const right = left.clone();
  right.position.set(cx + 2.1, cy + 1.9, cz);
  scene.add(right);

  const arch = new THREE.Mesh(
    new THREE.TorusGeometry(2.2, 0.7, 7, 10, Math.PI),
    archMat
  );

  arch.position.set(cx, cy + 3.1, cz);
  arch.rotation.z = Math.PI;
  scene.add(arch);

  const dark = new THREE.Mesh(
    new THREE.CircleGeometry(1.9, 16),
    new THREE.MeshBasicMaterial({
      color: 0x101715
    })
  );

  dark.position.set(cx, cy + 2.15, cz - 0.35);
  scene.add(dark);
}

function makePlayer() {
  const group = new THREE.Group();

  const skin = new THREE.MeshStandardMaterial({
    color: 0xc88f6b,
    roughness: 0.8
  });

  const shirt = new THREE.MeshStandardMaterial({
    color: 0xd6a45c,
    roughness: 0.9
  });

  const pants = new THREE.MeshStandardMaterial({
    color: 0x344b48,
    roughness: 1
  });

  const dark = new THREE.MeshStandardMaterial({
    color: 0x222c29,
    roughness: 0.9
  });

  const torso = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.48, 0.75, 4, 8),
    shirt
  );

  torso.position.y = 1.48;
  torso.castShadow = true;
  group.add(torso);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 12, 10),
    skin
  );

  head.position.y = 2.42;
  head.castShadow = true;
  group.add(head);

  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(
      0.35,
      10,
      8,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.52
    ),
    dark
  );

  hair.position.y = 2.55;
  group.add(hair);

  const leftArm = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.14, 0.52, 3, 6),
    shirt
  );

  leftArm.position.set(-0.61, 1.54, 0);
  leftArm.rotation.z = -0.18;
  leftArm.castShadow = true;
  group.add(leftArm);

  const rightArm = leftArm.clone();
  rightArm.position.x = 0.61;
  rightArm.rotation.z = 0.18;
  group.add(rightArm);

  const leftLeg = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.19, 0.58, 3, 6),
    pants
  );

  leftLeg.position.set(-0.25, 0.56, 0);
  leftLeg.castShadow = true;
  group.add(leftLeg);

  const rightLeg = leftLeg.clone();
  rightLeg.position.x = 0.25;
  group.add(rightLeg);

  const pack = new THREE.Mesh(
    new THREE.BoxGeometry(0.65, 0.78, 0.28),
    dark
  );

  pack.position.set(0, 1.55, 0.47);
  group.add(pack);

  group.userData.parts = {
    leftArm,
    rightArm,
    leftLeg,
    rightLeg
  };

  group.position.set(
    0,
    terrainHeight(0, 0),
    0
  );

  scene.add(group);

  player.group = group;
  player.position.copy(group.position);
}

function makeAnimal(x, z, colorHex) {
  const group = new THREE.Group();

  const fur = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 1
  });

  const dark = new THREE.MeshStandardMaterial({
    color: 0x3a3028,
    roughness: 1
  });

  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.72, 10, 8),
    fur
  );

  body.scale.set(1.25, 0.75, 0.72);
  body.position.y = 1.05;
  body.castShadow = true;
  group.add(body);

  const head = new THREE.Mesh(
    new THREE.SphereGeometry(0.34, 9, 8),
    fur
  );

  head.position.set(0, 1.5, -0.78);
  group.add(head);

  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 7, 6),
    dark
  );

  nose.position.set(0, 1.47, -1.08);
  group.add(nose);

  const legs = [];

  for (const sx of [-0.38, 0.38]) {
    for (const sz of [-0.35, 0.35]) {
      const leg = new THREE.Mesh(
        new THREE.CylinderGeometry(0.09, 0.07, 0.7, 6),
        dark
      );

      leg.position.set(sx, 0.45, sz);
      group.add(leg);
      legs.push(leg);
    }
  }

  group.position.set(
    x,
    terrainHeight(x, z),
    z
  );

  scene.add(group);

  animals.push({
    group,
    legs,
    direction: randRange(0, Math.PI * 2),
    timer: randRange(1, 4),
    phase: randRange(0, 6)
  });
}

function createRain() {
  const count = 380;
  const rainPositions = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    rainPositions[i * 3] = randRange(-45, 45);
    rainPositions[i * 3 + 1] = randRange(2, 35);
    rainPositions[i * 3 + 2] = randRange(-45, 45);
  }

  rainGeometry = new THREE.BufferGeometry();

  rainGeometry.setAttribute(
    'position',
    new THREE.BufferAttribute(rainPositions, 3)
  );

  const rainMaterial = new THREE.PointsMaterial({
    color: 0xd4e9f2,
    size: 0.12,
    transparent: true,
    opacity: 0.65
  });

  rainPoints = new THREE.Points(
    rainGeometry,
    rainMaterial
  );

  rainPoints.visible = false;
  scene.add(rainPoints);
}

function initializeWorld() {
  makeTerrain();
  addInstancedNature();
  scatterResources();
  makeLandmarks();
  makePlayer();

  makeAnimal(-25, -20, 0x9a7550);
  makeAnimal(36, 25, 0x8b8a6b);
  makeAnimal(52, -20, 0x9a7550);
  makeAnimal(-62, -40, 0x8b8a6b);

  createRain();
}

function updateInventory() {
  ui.inventory.textContent =
    `Wood ${player.inventory.wood} · ` +
    `Stone ${player.inventory.stone} · ` +
    `Berries ${player.inventory.berries}`;

  ui.tool.textContent =
    `Tool: ${player.tool === 'axe' ? 'stone axe' : 'none'}`;
}

function updateMission() {
  if (player.inventory.wood < 5) {
    ui.mission.textContent =
      `Gather 5 wood (${Math.min(5, player.inventory.wood)}/5).`;
  } else if (player.inventory.stone < 3) {
    ui.mission.textContent =
      `Find 3 stone (${Math.min(3, player.inventory.stone)}/3).`;
  } else if (!player.builtShelter) {
    ui.mission.textContent =
      'Build your first shelter from the backpack.';
  } else {
    ui.mission.textContent =
      'Shelter built. Explore the island lookout to the north.';
  }
}

function saveGame(showMessage = true) {
  const data = {
    position: [
      player.position.x,
      player.position.y,
      player.position.z
    ],
    yaw: player.yaw,
    inventory: player.inventory,
    tool: player.tool,
    health: player.health,
    hunger: player.hunger,
    thirst: player.thirst,
    stamina: player.stamina,
    collected: [...player.collected],
    builtShelter: player.builtShelter,
    dayTime
  };

  try {
    localStorage.setItem(
      'stranded-save-v1',
      JSON.stringify(data)
    );

    if (showMessage) {
      showToast('Game saved on this device.');
    }
  } catch (error) {
    if (showMessage) {
      showToast('Could not save. Check browser storage settings.');
    }
  }
}

function loadGame() {
  try {
    const raw = localStorage.getItem('stranded-save-v1');

    if (!raw) {
      return;
    }

    const data = JSON.parse(raw);

    if (Array.isArray(data.position) && data.position.length === 3) {
      player.position.set(
        Number(data.position[0]) || 0,
        Number(data.position[1]) || 0,
        Number(data.position[2]) || 0
      );

      player.yaw = Number(data.yaw) || 0;

      player.group.position.copy(player.position);
      player.group.rotation.y = player.yaw;
    }

    if (data.inventory) {
      for (const key of ['wood', 'stone', 'berries']) {
        player.inventory[key] =
          Math.max(0, Number(data.inventory[key]) || 0);
      }
    }

    player.tool = data.tool === 'axe' ? 'axe' : 'none';

    for (const key of ['health', 'hunger', 'thirst', 'stamina']) {
      const savedValue = Number(data[key]);

      player[key] = THREE.MathUtils.clamp(
        Number.isFinite(savedValue) ? savedValue : 100,
        0,
        100
      );
    }

    player.collected = new Set(
      Array.isArray(data.collected) ? data.collected : []
    );

    player.builtShelter = Boolean(data.builtShelter);

    dayTime = Number.isFinite(data.dayTime)
      ? data.dayTime
      : dayTime;

    for (const resource of resources) {
      if (player.collected.has(resource.id)) {
        resource.active = false;
        scene.remove(resource.mesh);
      }
    }

    if (player.builtShelter) {
      placeShelter(false);
    }

    updateInventory();
    updateMission();
  } catch (error) {
    console.warn('Save data could not be loaded:', error);
  }
}

function placeShelter(announce = true) {
  const group = new THREE.Group();

  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x85613b,
    roughness: 1
  });

  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x6b5940,
    roughness: 1
  });

  const floor = new THREE.Mesh(
    new THREE.BoxGeometry(4.4, 0.22, 3.2),
    woodMat
  );

  floor.position.y = 0.15;
  group.add(floor);

  for (const x of [-1.8, 1.8]) {
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.16, 2.4, 6),
      woodMat
    );

    post.position.set(x, 1.2, -1.2);
    group.add(post);
  }

  const roof = new THREE.Mesh(
    new THREE.ConeGeometry(3.1, 1.8, 4),
    roofMat
  );

  roof.rotation.y = Math.PI / 4;
  roof.position.set(0, 2.5, -0.5);
  roof.scale.set(1, 1, 0.78);
  group.add(roof);

  const fire = new THREE.Mesh(
    new THREE.ConeGeometry(0.38, 0.9, 6),
    new THREE.MeshStandardMaterial({
      color: 0xf18a3e,
      emissive: 0xc94c12,
      emissiveIntensity: 1.1
    })
  );

  fire.position.set(0, 0.65, 1.5);
  group.add(fire);

  const glow = new THREE.PointLight(
    0xffa35a,
    1.2,
    9
  );

  glow.position.set(0, 1.1, 1.5);
  group.add(glow);

  const forward = new THREE.Vector3(0, 0, -1)
    .applyAxisAngle(
      new THREE.Vector3(0, 1, 0),
      player.yaw
    );

  const position = player.position.clone()
    .add(forward.multiplyScalar(5));

  position.y = terrainHeight(position.x, position.z);

  group.position.copy(position);
  group.rotation.y = player.yaw;

  scene.add(group);
  shelterMesh = group;

  if (announce) {
    showToast('Shelter built. Your island base is ready.');
  }
}

function craftAxe() {
  if (player.tool === 'axe') {
    showToast('You already have a stone axe.');
    return;
  }

  if (
    player.inventory.wood < 3 ||
    player.inventory.stone < 2
  ) {
    showToast('You need 3 wood and 2 stone.');
    return;
  }

  player.inventory.wood -= 3;
  player.inventory.stone -= 2;
  player.tool = 'axe';

  updateInventory();
  updateMission();

  showToast('Stone axe crafted. Gathering is more efficient.');
  saveGame(false);
}

function buildShelter() {
  if (player.builtShelter) {
    showToast('You have already built your shelter.');
    return;
  }

  if (
    player.inventory.wood < 8 ||
    player.inventory.stone < 3
  ) {
    showToast('You need 8 wood and 3 stone.');
    return;
  }

  player.inventory.wood -= 8;
  player.inventory.stone -= 3;
  player.builtShelter = true;

  placeShelter(true);

  updateInventory();
  updateMission();
  saveGame(false);
}

function nearestResource() {
  let best = null;
  let bestDistance = 4.8;

  for (const resource of resources) {
    if (!resource.active) {
      continue;
    }

    const distance = player.position.distanceTo(
      resource.mesh.position
    );

    if (distance < bestDistance) {
      best = resource;
      bestDistance = distance;
    }
  }

  return best;
}

function gather() {
  const resource = nearestResource();

  if (!resource) {
    showToast('No resources nearby. Explore the forest and shore.');
    return;
  }

  const amount =
    player.tool === 'axe' && resource.kind === 'wood'
      ? 2
      : 1;

  player.inventory[resource.kind] += amount;
  player.collected.add(resource.id);

  resource.active = false;
  scene.remove(resource.mesh);

  updateInventory();
  updateMission();

  const name =
    resource.kind === 'berries' ? 'berries' : resource.kind;

  showToast(`Collected ${amount} ${name}.`);
  saveGame(false);
}

function eatBerry() {
  if (player.inventory.berries <= 0) {
    showToast('No berries in your backpack.');
    return;
  }

  if (player.hunger > 94 && player.thirst > 94) {
    showToast('You are not hungry right now.');
    return;
  }

  player.inventory.berries--;

  player.hunger = Math.min(
    100,
    player.hunger + 24
  );

  player.thirst = Math.min(
    100,
    player.thirst + 7
  );

  updateInventory();
  updateBars();

  showToast('You ate berries.');
  saveGame(false);
}

function jump() {
  if (player.grounded && player.position.y > -0.2) {
    player.verticalVelocity = 7.2;
    player.grounded = false;
  }
}

function toggleCamera() {
  cameraMode = cameraMode === 'back' ? 'front' : 'back';

  showToast(
    cameraMode === 'back'
      ? 'Back camera'
      : 'Front camera'
  );
}

function updateBars() {
  ui.health.style.width = `${player.health}%`;
  ui.hunger.style.width = `${player.hunger}%`;
  ui.thirst.style.width = `${player.thirst}%`;
  ui.stamina.style.width = `${player.stamina}%`;
}

function getInput() {
  const keyX =
    (keys.KeyD || keys.ArrowRight ? 1 : 0) -
    (keys.KeyA || keys.ArrowLeft ? 1 : 0);

  const keyY =
    (keys.KeyW || keys.ArrowUp ? 1 : 0) -
    (keys.KeyS || keys.ArrowDown ? 1 : 0);

  const x =
    Math.abs(joystick.x) > Math.abs(keyX)
      ? joystick.x
      : keyX;

  const y =
    Math.abs(joystick.y) > Math.abs(keyY)
      ? joystick.y
      : keyY;

  const length = Math.hypot(x, y);

  if (length > 1) {
    return {
      x: x / length,
      y: y / length
    };
  }

  return { x, y };
}

function updatePlayer(dt) {
  const input = getInput();

  const magnitude = Math.min(
    1,
    Math.hypot(input.x, input.y)
  );

  const wantsRun =
    Boolean(
      keys.ShiftLeft ||
      keys.ShiftRight ||
      runHeld
    ) &&
    magnitude > 0.1 &&
    player.stamina > 1;

  const terrain = terrainHeight(
    player.position.x,
    player.position.z
  );

  const swimming = terrain < 0.35;

  const speed =
    (wantsRun ? 8.4 : 4.8) *
    (swimming ? 0.58 : 1);

  if (wantsRun) {
    player.stamina = Math.max(
      0,
      player.stamina - 20 * dt
    );
  } else {
    player.stamina = Math.min(
      100,
      player.stamina + 14 * dt
    );
  }

  if (magnitude > 0.06) {
    const forward = new THREE.Vector3(0, 0, -1)
      .applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        player.yaw
      );

    const right = new THREE.Vector3(1, 0, 0)
      .applyAxisAngle(
        new THREE.Vector3(0, 1, 0),
        player.yaw
      );

    const direction = forward
      .multiplyScalar(input.y)
      .add(right.multiplyScalar(input.x))
      .normalize();

    const desiredYaw = Math.atan2(
      -direction.x,
      -direction.z
    );

    let difference =
      THREE.MathUtils.euclideanModulo(
        desiredYaw - player.yaw + Math.PI,
        Math.PI * 2
      ) - Math.PI;

    player.yaw += difference * Math.min(1, dt * 9);

    player.position.x +=
      direction.x * speed * magnitude * dt;

    player.position.z +=
      direction.z * speed * magnitude * dt;

    const radius = Math.hypot(
      player.position.x,
      player.position.z
    );

    if (radius > WORLD_RADIUS - 2) {
      const scale = (WORLD_RADIUS - 2) / radius;

      player.position.x *= scale;
      player.position.z *= scale;
    }

    player.moving = true;

    walkPhase += dt * (wantsRun ? 13 : 8);
  } else {
    player.moving = false;
  }

  const ground = terrainHeight(
    player.position.x,
    player.position.z
  );

  const isWater = ground < 0.25;

  if (!isWater && !player.grounded) {
    player.verticalVelocity -= 18 * dt;
    player.position.y += player.verticalVelocity * dt;

    const floor = ground;

    if (player.position.y <= floor) {
      player.position.y = floor;
      player.verticalVelocity = 0;
      player.grounded = true;
    }
  } else if (!isWater) {
    player.position.y = ground;
  } else {
    player.position.y = THREE.MathUtils.lerp(
      player.position.y,
      0.1,
      Math.min(1, dt * 4)
    );

    player.grounded = true;
    player.verticalVelocity = 0;
  }

  player.group.position.copy(player.position);
  player.group.rotation.y = player.yaw;

  const parts = player.group.userData.parts;

  const swing = player.moving
    ? Math.sin(walkPhase) * 0.52
    : 0;

  parts.leftArm.rotation.x = swing;
  parts.rightArm.rotation.x = -swing;
  parts.leftLeg.rotation.x = -swing;
  parts.rightLeg.rotation.x = swing;

  player.hunger = Math.max(
    0,
    player.hunger - dt * 0.11
  );

  player.thirst = Math.max(
    0,
    player.thirst - dt * (isWater ? 0.07 : 0.2)
  );

  if (player.hunger <= 0 || player.thirst <= 0) {
    player.health = Math.max(
      0,
      player.health - dt * 1.2
    );
  }

  if (player.health <= 0) {
    player.health = 55;
    player.hunger = 55;
    player.thirst = 55;

    player.position.set(
      0,
      terrainHeight(0, 0),
      0
    );

    player.group.position.copy(player.position);

    showToast(
      'You recovered at the beach. Your backpack was kept.'
    );
  }

  updateBars();
}

function updateCamera(dt) {
  const offset = new THREE.Vector3(
    0,
    3.7,
    cameraMode === 'back' ? 8.5 : -8.5
  );

  offset.applyAxisAngle(
    new THREE.Vector3(0, 1, 0),
    player.yaw
  );

  const desired = player.position.clone().add(offset);

  camera.position.lerp(
    desired,
    Math.min(1, dt * 5)
  );

  const target = player.position.clone().add(
    new THREE.Vector3(0, 1.65, 0)
  );

  camera.lookAt(target);
}

function updateAnimals(dt) {
  for (const animal of animals) {
    animal.timer -= dt;

    if (animal.timer <= 0) {
      animal.direction += randRange(-1.3, 1.3);
      animal.timer = randRange(2, 5);
    }

    const distance = animal.group.position.distanceTo(
      player.position
    );

    if (distance < 8) {
      const away = animal.group.position.clone()
        .sub(player.position);

      animal.direction = Math.atan2(
        away.x,
        away.z
      );
    }

    const speed = distance < 8 ? 3.8 : 0.8;

    animal.group.position.x +=
      Math.sin(animal.direction) * speed * dt;

    animal.group.position.z +=
      Math.cos(animal.direction) * speed * dt;

    const radius = Math.hypot(
      animal.group.position.x,
      animal.group.position.z
    );

    if (radius > 85) {
      animal.direction += Math.PI;
    }

    animal.group.position.y = terrainHeight(
      animal.group.position.x,
      animal.group.position.z
    );

    animal.group.rotation.y = animal.direction + Math.PI;

    animal.phase += dt * (distance < 8 ? 11 : 4);

    animal.legs.forEach((leg, index) => {
      leg.rotation.x = Math.sin(
        animal.phase + (index % 2) * Math.PI
      ) * 0.3;
    });
  }
}

function updateDayNight(dt) {
  dayTime = (dayTime + dt / 900) % 1;

  const sunHeight = Math.sin(
    dayTime * Math.PI * 2 - Math.PI / 2
  );

  const daylight = THREE.MathUtils.clamp(
    (sunHeight + 0.16) / 0.76,
    0.1,
    1
  );

  sun.intensity = 0.25 + daylight * 2.0;
  hemiLight.intensity = 0.35 + daylight * 0.9;

  sun.position.set(
    Math.cos(dayTime * Math.PI * 2) * 70,
    18 + daylight * 75,
    Math.sin(dayTime * Math.PI * 2) * 55
  );

  const skyDay = new THREE.Color(0x9bc8cb);
  const skyNight = new THREE.Color(0x101d35);

  const sky = skyNight.clone().lerp(
    skyDay,
    daylight
  );

  scene.background.copy(sky);
  scene.fog.color.copy(sky);

  const totalMinutes = Math.floor(dayTime * 24 * 60);

  const hour = String(
    Math.floor(totalMinutes / 60)
  ).padStart(2, '0');

  const minute = String(
    totalMinutes % 60
  ).padStart(2, '0');

  const dayNumber = Math.floor(elapsed / 900) + 1;

  ui.clock.textContent = `DAY ${dayNumber} · ${hour}:${minute}`;

  rainTimer -= dt;

  if (rainTimer <= 0) {
    raining = random() < 0.18;
    rainTimer = randRange(40, 75);
  }

  rainPoints.visible = raining;

  if (raining) {
    const p = rainGeometry.attributes.position.array;

    for (let i = 0; i < p.length; i += 3) {
      p[i] +=
        (player.position.x - p[i]) * dt * 0.08;

      p[i + 1] -= 20 * dt;

      p[i + 2] +=
        (player.position.z - p[i + 2]) * dt * 0.08;

      if (p[i + 1] < 0) {
        p[i] = player.position.x + randRange(-35, 35);
        p[i + 1] = randRange(18, 34);
        p[i + 2] = player.position.z + randRange(-35, 35);
      }
    }

    rainGeometry.attributes.position.needsUpdate = true;
  }
}

function updateHints() {
  const near = nearestResource();

  if (near) {
    ui.hint.textContent =
      `Nearby: ${near.kind} · tap GATHER`;
  } else if (
    Math.hypot(
      player.position.x - 7,
      player.position.z + 63
    ) < 12
  ) {
    ui.hint.textContent =
      'The old lookout · explore this place';
  } else if (
    Math.hypot(
      player.position.x + 48,
      player.position.z - 19
    ) < 10
  ) {
    ui.hint.textContent =
      'A dark cave entrance · discovery awaits';
  } else if (
    terrainHeight(player.position.x, player.position.z) < 0.3
  ) {
    ui.hint.textContent =
      'Shallow water · movement is slower';
  } else {
    ui.hint.textContent =
      'Explore · gather · craft · survive';
  }
}

function bindControls() {
  window.addEventListener('keydown', (event) => {
    keys[event.code] = true;

    if (
      [
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space'
      ].includes(event.code)
    ) {
      event.preventDefault();
    }

    if (event.code === 'Space') jump();
    if (event.code === 'KeyE') gather();
    if (event.code === 'KeyQ') eatBerry();
    if (event.code === 'KeyV') toggleCamera();
    if (event.code === 'KeyC') craftAxe();
    if (event.code === 'KeyB') buildShelter();
  }, { passive: false });

  window.addEventListener('keyup', (event) => {
    keys[event.code] = false;
  });

  window.addEventListener('blur', () => {
    for (const key of Object.keys(keys)) {
      keys[key] = false;
    }

    joystick.x = 0;
    joystick.y = 0;
    runHeld = false;
  });

  const stick = $('joystick');
  const knob = $('joystick-knob');

  const updateStick = (event) => {
    const rect = stick.getBoundingClientRect();

    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    const max = rect.width * 0.34;

    const dx = event.clientX - centerX;
    const dy = event.clientY - centerY;

    const distance = Math.hypot(dx, dy);

    const scale = distance > max
      ? max / distance
      : 1;

    const px = dx * scale;
    const py = dy * scale;

    joystick.x = px / max;
    joystick.y = -py / max;

    knob.style.transform =
      `translate(${px}px, ${py}px)`;
  };

  stick.addEventListener('pointerdown', (event) => {
    joystick.pointer = event.pointerId;

    stick.setPointerCapture(event.pointerId);
    updateStick(event);
  });

  stick.addEventListener('pointermove', (event) => {
    if (event.pointerId === joystick.pointer) {
      updateStick(event);
    }
  });

  const resetStick = (event) => {
    if (event.pointerId !== joystick.pointer) {
      return;
    }

    joystick.pointer = null;
    joystick.x = 0;
    joystick.y = 0;

    knob.style.transform = 'translate(0px, 0px)';
  };

  stick.addEventListener('pointerup', resetStick);
  stick.addEventListener('pointercancel', resetStick);

  $('view-button').addEventListener('click', toggleCamera);
  $('jump-button').addEventListener('click', jump);
  $('gather-button').addEventListener('click', gather);
  $('eat-button').addEventListener('click', eatBerry);

  $('craft-button').addEventListener('click', craftAxe);
  $('build-button').addEventListener('click', buildShelter);

  $('inventory-toggle').addEventListener('click', () => {
    document.body.classList.toggle('inventory-collapsed');

    $('inventory-toggle').textContent =
      document.body.classList.contains('inventory-collapsed')
        ? '+'
        : '−';
  });

  const runButton = $('run-button');

  runButton.addEventListener('pointerdown', (event) => {
    runHeld = true;
    runButton.setPointerCapture(event.pointerId);
  });

  const stopRun = () => {
    runHeld = false;
  };

  runButton.addEventListener('pointerup', stopRun);
  runButton.addEventListener('pointercancel', stopRun);
  runButton.addEventListener('lostpointercapture', stopRun);

  window.addEventListener('beforeunload', () => {
    saveGame(false);
  });
}

function resize() {
  const width = window.innerWidth;
  const height = window.innerHeight;

  camera.aspect = width / height;
  camera.updateProjectionMatrix();

  renderer.setSize(width, height);
}

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.04);

  elapsed += dt;

  if (!gamePaused) {
    updatePlayer(dt);
    updateCamera(dt);
    updateAnimals(dt);
    updateDayNight(dt);

    for (const resource of resources) {
      if (resource.active) {
        resource.mesh.position.y =
          resource.baseY +
          Math.sin(elapsed * 2 + resource.phase) * 0.07;
      }
    }

    updateHints();

    if (toastTimer > 0) {
      toastTimer -= dt;

      if (toastTimer <= 0) {
        ui.toast.classList.remove('show');
      }
    }
  }

  renderer.render(scene, camera);
}

function start() {
  initializeWorld();
  loadGame();
  bindControls();

  updateInventory();
  updateMission();
  updateBars();

  window.addEventListener('resize', resize);

  animate();

  ui.loading.style.opacity = '0';

  window.setTimeout(() => {
    ui.loading.style.display = 'none';
    showToast('Find resources and build a shelter.');
  }, 550);
}

start();

if (
  'serviceWorker' in navigator &&
  location.protocol.startsWith('http')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js')
      .catch((error) => {
        console.warn(
          'Offline support could not be enabled:',
          error
        );
      });
  });
}