import { useEffect, useRef, useState } from 'react';
import { Film } from 'lucide-react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  CAMERA_PRESET_TARGETS,
  CHANGER_ANCHOR_POS,
  computeChangerTransferPose,
  computeDiscFocusCameraPose,
  computeMagazineDiscSlotPose,
  computeTonearmAngles,
  computeVinylAngularVelocity,
  MAGAZINE_DISC_COUNT,
  PLATTER_REST_POS,
  type ArtworkTheme,
  type DiscTransferPhase,
  type JukeboxCameraPreset,
  type PlaybackSpeed,
  type PodcastEpisode,
} from '../utils/jukeboxLogic';
import {
  createVinylGrooveTextures,
  createVinylLabelTexture,
  createWalnutCabinetTexture,
} from '../utils/jukebox3dTextures';

interface Jukebox3DSceneProps {
  episodes: PodcastEpisode[];
  episode: PodcastEpisode | null;
  isPlaying: boolean;
  progressRatio: number;
  playbackSpeed: PlaybackSpeed;
  vuAverage: number;
  cameraPreset: JukeboxCameraPreset;
  discFocusSeq?: number;
  isVideoActive?: boolean;
  onSelectPreset: (preset: JukeboxCameraPreset) => void;
  onSelectDiscEpisode: (episode: PodcastEpisode) => void;
  onDiscTransferComplete?: (episodeId: string) => void;
  onSwitchToMp4?: () => void;
}

const THEME_ACCENT_HEX: Record<ArtworkTheme, string> = {
  medianoche: '#FF2E7E',
  vinilo: '#FF9E2C',
  orbital: '#2CE6C8',
  cafeteria: '#FF6B4A',
  drive: '#38BDF8',
};

const _camPosTarget = new THREE.Vector3();
const _orbitTarget = new THREE.Vector3();

export function Jukebox3DScene({
  episodes,
  episode,
  isPlaying,
  progressRatio,
  playbackSpeed,
  vuAverage,
  cameraPreset,
  discFocusSeq = 0,
  isVideoActive = false,
  onSelectPreset,
  onSelectDiscEpisode,
  onDiscTransferComplete,
  onSwitchToMp4,
}: Jukebox3DSceneProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglLost, setWebglLost] = useState(false);
  const [hoveredEpisode, setHoveredEpisode] = useState<PodcastEpisode | null>(null);
  const [transferPhase, setTransferPhase] = useState<DiscTransferPhase>('idle');

  const magazineEpisodes = episodes.slice(0, MAGAZINE_DISC_COUNT);
  const activeSlotIndex = episode
    ? magazineEpisodes.findIndex((ep) => ep.id === episode.id)
    : -1;

  // Mutable live state refs so React updates never tear down the WebGLRenderer
  const stateRef = useRef({
    episodes: magazineEpisodes,
    activeEpisodeId: episode?.id ?? '',
    activeSlotIndex,
    focusSeq: discFocusSeq,
    isPlaying,
    progressRatio,
    playbackSpeed,
    vuAverage,
    cameraPreset,
    cameraTransitioning: false,
    cameraFollowTransfer: false,
    hoveredSlotIndex: -1,
    hoveredPlatter: false,
    transferActive: false,
    transferProgress: 1,
    transferTargetSlot: activeSlotIndex,
    transferPhase: 'idle' as DiscTransferPhase,
    postTransferHoldSec: -1,
    platterFocusHoldSec: -1,
    onSelectDiscEpisode,
    onDiscTransferComplete,
  });

  stateRef.current.episodes = magazineEpisodes;
  stateRef.current.isPlaying = isPlaying;
  stateRef.current.progressRatio = progressRatio;
  stateRef.current.playbackSpeed = playbackSpeed;
  stateRef.current.vuAverage = vuAverage;
  stateRef.current.onSelectDiscEpisode = onSelectDiscEpisode;
  stateRef.current.onDiscTransferComplete = onDiscTransferComplete;

  const sceneRefs = useRef<{
    requestActiveLoop?: () => void;
    updateLabel?: (ep: PodcastEpisode | null) => void;
    updateMagazineSlots?: (eps: PodcastEpisode[]) => void;
    startDiscTransfer?: (slotIndex: number) => void;
    startPlatterFocus?: () => void;
    triggerCameraPreset?: (preset: JukeboxCameraPreset) => void;
  }>({});

  // Trigger label texture + changer arm pickup sequence when active episode changes
  useEffect(() => {
    const prevId = stateRef.current.activeEpisodeId;
    const nextId = episode?.id ?? '';
    const prevFocusSeq = stateRef.current.focusSeq;
    stateRef.current.activeEpisodeId = nextId;
    stateRef.current.activeSlotIndex = activeSlotIndex;
    stateRef.current.focusSeq = discFocusSeq;
    sceneRefs.current.updateLabel?.(episode);

    if (episode && activeSlotIndex >= 0 && prevId !== nextId) {
      sceneRefs.current.startDiscTransfer?.(activeSlotIndex);
    } else if (episode && activeSlotIndex >= 0 && prevId === nextId && discFocusSeq > prevFocusSeq) {
      sceneRefs.current.startPlatterFocus?.();
    } else if (!episode) {
      stateRef.current.transferActive = false;
      stateRef.current.cameraFollowTransfer = false;
      stateRef.current.postTransferHoldSec = -1;
      stateRef.current.platterFocusHoldSec = -1;
      stateRef.current.transferPhase = 'idle';
      setTransferPhase('idle');
      sceneRefs.current.requestActiveLoop?.();
    }
  }, [episode, activeSlotIndex, discFocusSeq]);

  // Keep the rack discs synced with the loaded episodes (local or Drive)
  useEffect(() => {
    sceneRefs.current.updateMagazineSlots?.(magazineEpisodes);
  }, [magazineEpisodes]);

  // Trigger smooth camera preset glide
  useEffect(() => {
    stateRef.current.cameraPreset = cameraPreset;
    if (!stateRef.current.cameraFollowTransfer) {
      sceneRefs.current.triggerCameraPreset?.(cameraPreset);
    }
  }, [cameraPreset]);

  // Wake up animation loop whenever playback starts or stops
  useEffect(() => {
    sceneRefs.current.requestActiveLoop?.();
  }, [isPlaying, playbackSpeed]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    // Detect software WebGL (headless Chromium SwiftShader / llvmpipe)
    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let width = container.clientWidth || 520;
    let height = container.clientHeight || 360;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#07050A');
    scene.fog = new THREE.FogExp2('#07050A', 0.082);

    const camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 45);
    const initialCam = CAMERA_PRESET_TARGETS.cabina;
    camera.position.set(...initialCam.pos);

    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.setSize(width, height);
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1);

    // Studio environment map for chrome, aluminum & vinyl clearcoat
    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    // OrbitControls
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(...initialCam.target);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.minDistance = 2.0;
    controls.maxDistance = 7.2;
    controls.minPolarAngle = 0.25;
    controls.maxPolarAngle = Math.PI / 2 - 0.12;
    controls.minAzimuthAngle = -Math.PI / 2.2;
    controls.maxAzimuthAngle = Math.PI / 2.2;
    controls.update();

    // Studio 3-point lighting + jukebox neon point accents
    const hemiLight = new THREE.HemisphereLight('#6CC7D9', '#1D120D', 0.7);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight('#FFE4C4', 2.1);
    keyLight.position.set(3.5, 6.2, 4.2);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -3.5;
      keyLight.shadow.camera.right = 3.5;
      keyLight.shadow.camera.top = 3.5;
      keyLight.shadow.camera.bottom = -3.5;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#2CE6C8', 0.95);
    rimLight.position.set(-4.0, 3.2, -3.5);
    scene.add(rimLight);

    const amberNeonLight = new THREE.PointLight('#FF9E2C', 2.4, 8, 1.8);
    amberNeonLight.position.set(-1.7, 1.4, 0.7);
    scene.add(amberNeonLight);

    const magentaNeonLight = new THREE.PointLight('#FF2E7E', 2.2, 8, 1.8);
    magentaNeonLight.position.set(1.7, 1.5, -0.4);
    scene.add(magentaNeonLight);

    // Track disposable resources
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometries.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materials.push(m);
      return m;
    };

    // --- MATERIALS ---
    const walnutTex = createWalnutCabinetTexture(maxAnisotropy);
    textures.push(walnutTex);

    const walnutMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: walnutTex,
        roughness: 0.42,
        metalness: 0.08,
      }),
    );

    const darkChassisMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#130F17',
        roughness: 0.55,
        metalness: 0.35,
      }),
    );

    const chromeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#E6E2EE',
        metalness: 0.96,
        roughness: 0.14,
      }),
    );

    const brushedAluMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#B8B1C2',
        metalness: 0.9,
        roughness: 0.28,
        anisotropy: 0.7,
      }),
    );

    const brassAccentMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FFB44C',
        metalness: 0.88,
        roughness: 0.22,
      }),
    );

    const amberNeonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FF9E2C',
        emissive: '#FF8C1A',
        emissiveIntensity: 1.8,
        roughness: 0.25,
      }),
    );

    const magentaNeonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#FF2E7E',
        emissive: '#FF1F70',
        emissiveIntensity: 1.7,
        roughness: 0.25,
      }),
    );

    const tealNeonMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#2CE6C8',
        emissive: '#1FD1B5',
        emissiveIntensity: 1.5,
        roughness: 0.25,
      }),
    );

    // --- ROOT JUKEBOX STAGE GROUP ---
    const jukeboxGroup = new THREE.Group();
    scene.add(jukeboxGroup);

    // 1. Ground stage & soft contact shadow
    const stagePlane = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(24, 24)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#040307',
          roughness: 0.96,
          metalness: 0.02,
          envMapIntensity: 0.12,
        }),
      ),
    );
    stagePlane.rotation.x = -Math.PI / 2;
    stagePlane.position.y = -0.02;
    stagePlane.receiveShadow = true;
    scene.add(stagePlane);

    // 2. Main Walnut Jukebox Deck Plinth
    const plinthBase = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.1, 0.24, 3.2)),
      walnutMat,
    );
    plinthBase.position.set(0, 0.12, 0);
    plinthBase.castShadow = true;
    plinthBase.receiveShadow = true;
    jukeboxGroup.add(plinthBase);

    const plinthTopPlate = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(3.82, 0.06, 2.94)),
      darkChassisMat,
    );
    plinthTopPlate.position.set(0, 0.27, 0);
    plinthTopPlate.receiveShadow = true;
    jukeboxGroup.add(plinthTopPlate);

    // Front brushed chrome bumper molding & classic coin escutcheon
    const frontChromeTrim = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(4.14, 0.07, 0.08)),
      chromeMat,
    );
    frontChromeTrim.position.set(0, 0.22, 1.6);
    jukeboxGroup.add(frontChromeTrim);

    const coinEscutcheon = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.32, 0.13, 0.05)),
      brassAccentMat,
    );
    coinEscutcheon.position.set(1.42, 0.14, 1.61);
    jukeboxGroup.add(coinEscutcheon);

    const coinSlot = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.03, 0.07, 0.02)),
      darkChassisMat,
    );
    coinSlot.position.set(1.42, 0.14, 1.635);
    jukeboxGroup.add(coinSlot);

    // 3. Iconic Wurlitzer Cathedral Arch & Neon Pilasters
    const archGroup = new THREE.Group();
    archGroup.position.set(0, 0.28, -1.25);
    jukeboxGroup.add(archGroup);

    const smokedBackplateMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: '#160D14',
        roughness: 0.42,
        metalness: 0.45,
        envMapIntensity: 0.35,
      }),
    );

    const archBackSemi = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(1.43, 48, 0, Math.PI)),
      smokedBackplateMat,
    );
    archBackSemi.position.set(0, 1.08, -0.09);
    archGroup.add(archBackSemi);

    const archBackLower = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.86, 1.08, 0.06)),
      smokedBackplateMat,
    );
    archBackLower.position.set(0, 0.54, -0.12);
    archGroup.add(archBackLower);

    for (const xSign of [-1, 1]) {
      const column = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(0.34, 1.16, 0.3)),
        walnutMat,
      );
      column.position.set(xSign * 1.75, 0.58, 0);
      column.castShadow = true;
      archGroup.add(column);

      const tubeOuter = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.045, 0.045, 1.08, 16)),
        amberNeonMat,
      );
      tubeOuter.position.set(xSign * 1.55, 0.56, 0.15);
      archGroup.add(tubeOuter);

      const tubeInner = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 1.02, 16)),
        magentaNeonMat,
      );
      tubeInner.position.set(xSign * 1.44, 0.55, 0.12);
      archGroup.add(tubeInner);

      for (const capY of [0.06, 1.12]) {
        const cap = new THREE.Mesh(
          trackGeo(new THREE.CylinderGeometry(0.075, 0.085, 0.08, 16)),
          chromeMat,
        );
        cap.position.set(xSign * 1.55, capY, 0.15);
        archGroup.add(cap);
      }
    }

    const outerChromeArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.75, 0.095, 16, 48, Math.PI)),
      chromeMat,
    );
    outerChromeArch.position.set(0, 1.08, 0);
    archGroup.add(outerChromeArch);

    const innerAmberArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.56, 0.045, 14, 48, Math.PI)),
      amberNeonMat,
    );
    innerAmberArch.position.set(0, 1.08, 0.12);
    archGroup.add(innerAmberArch);

    const innerMagentaArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.44, 0.035, 14, 48, Math.PI)),
      magentaNeonMat,
    );
    innerMagentaArch.position.set(0, 1.08, 0.1);
    archGroup.add(innerMagentaArch);

    const speakerTransom = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.76, 0.075, 0.08)),
      chromeMat,
    );
    speakerTransom.position.set(0, 1.06, -0.02);
    archGroup.add(speakerTransom);

    for (let i = -3; i <= 3; i++) {
      const ribH = 1.38 - Math.abs(i) * 0.13;
      const rib = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(0.018, 0.018, ribH, 10)),
        chromeMat,
      );
      rib.position.set(i * 0.22, 1.06 + ribH / 2, -0.02);
      archGroup.add(rib);
    }

    const keystoneRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.16, 0.024, 12, 24)),
      chromeMat,
    );
    keystoneRing.position.set(0, 2.46, 0.1);
    archGroup.add(keystoneRing);

    const keystone = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.135, 0.135, 0.05, 24)),
      tealNeonMat,
    );
    keystone.rotation.x = Math.PI / 2;
    keystone.position.set(0, 2.46, 0.1);
    archGroup.add(keystone);

    // 4. 16 Interactive Podcast Vinyl Discs in the Jukebox Magazine Rack
    const magazineRail = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(2.65, 0.065, 0.28)),
      chromeMat,
    );
    magazineRail.position.set(0, 0.33, -0.98);
    jukeboxGroup.add(magazineRail);

    const miniVinylGeo = trackGeo(new THREE.CylinderGeometry(0.25, 0.25, 0.014, 28));
    const miniLabelGeo = trackGeo(new THREE.CylinderGeometry(0.1, 0.1, 0.018, 20));
    const miniRimGeo = trackGeo(new THREE.TorusGeometry(0.25, 0.008, 8, 28));
    const miniHitGeo = trackGeo(new THREE.CylinderGeometry(0.265, 0.265, 0.1, 14));
    const slotDividerGeo = trackGeo(new THREE.BoxGeometry(0.018, 0.035, 0.24));

    const miniVinylMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#0C0A10',
        roughness: 0.28,
        metalness: 0.08,
        clearcoat: 0.75,
        clearcoatRoughness: 0.2,
      }),
    );

    const invisibleHitMat = trackMat(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    );

    interface MagazineDiscSlot {
      index: number;
      basePose: ReturnType<typeof computeMagazineDiscSlotPose>;
      group: THREE.Group;
      labelMat: THREE.MeshStandardMaterial;
      rimMat: THREE.MeshStandardMaterial;
      hitMesh: THREE.Mesh;
    }

    const magazineSlots: MagazineDiscSlot[] = [];
    const clickableHitMeshes: THREE.Mesh[] = [];

    for (let i = 0; i < MAGAZINE_DISC_COUNT; i++) {
      const slotPose = computeMagazineDiscSlotPose(i, MAGAZINE_DISC_COUNT);

      // Slotted cradle divider on the chrome rail
      const divider = new THREE.Mesh(slotDividerGeo, darkChassisMat);
      divider.position.set(slotPose.x, 0.37, slotPose.z);
      jukeboxGroup.add(divider);

      const discGroup = new THREE.Group();
      discGroup.position.set(slotPose.x, slotPose.y, slotPose.z);
      discGroup.rotation.set(slotPose.rotX, slotPose.rotY, slotPose.rotZ);
      jukeboxGroup.add(discGroup);

      const discBody = new THREE.Mesh(miniVinylGeo, miniVinylMat);
      discBody.castShadow = true;
      discGroup.add(discBody);

      const initialEp = stateRef.current.episodes[i];
      const accentHex = initialEp ? THEME_ACCENT_HEX[initialEp.artworkTheme] : '#FF9E2C';

      const slotLabelMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: accentHex,
          roughness: 0.45,
          metalness: 0.15,
        }),
      );
      const labelPuck = new THREE.Mesh(miniLabelGeo, slotLabelMat);
      discGroup.add(labelPuck);

      const slotRimMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: accentHex,
          emissive: accentHex,
          emissiveIntensity: 0.18,
          roughness: 0.3,
        }),
      );
      const rimHalo = new THREE.Mesh(miniRimGeo, slotRimMat);
      rimHalo.rotation.x = Math.PI / 2;
      discGroup.add(rimHalo);

      const hitMesh = new THREE.Mesh(miniHitGeo, invisibleHitMat);
      hitMesh.userData.slotIndex = i;
      discGroup.add(hitMesh);
      clickableHitMeshes.push(hitMesh);

      magazineSlots.push({
        index: i,
        basePose: slotPose,
        group: discGroup,
        labelMat: slotLabelMat,
        rimMat: slotRimMat,
        hitMesh,
      });
    }

    // 5. Spinning 3D Turntable Platter + Vinyl Disc + Episode Label + Spindle
    const turntablePivot = new THREE.Group();
    turntablePivot.position.set(PLATTER_REST_POS.x, 0.3, PLATTER_REST_POS.z);
    jukeboxGroup.add(turntablePivot);

    const aluPlatter = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.18, 1.22, 0.09, 64)),
      brushedAluMat,
    );
    aluPlatter.position.y = 0.045;
    aluPlatter.castShadow = true;
    aluPlatter.receiveShadow = true;
    turntablePivot.add(aluPlatter);

    // Dark charcoal anti-slip turntable mat visible when changer arm swaps discs
    const rubberMatMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.13, 1.13, 0.014, 48)),
      trackMat(
        new THREE.MeshStandardMaterial({
          color: '#17131D',
          roughness: 0.85,
          metalness: 0.05,
        }),
      ),
    );
    rubberMatMesh.position.y = 0.095;
    rubberMatMesh.receiveShadow = true;
    turntablePivot.add(rubberMatMesh);

    const strobeRing = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(1.19, 0.016, 12, 64)),
      brassAccentMat,
    );
    strobeRing.rotation.x = Math.PI / 2;
    strobeRing.position.y = 0.09;
    turntablePivot.add(strobeRing);

    // Center spindle mounted on platter so it stays visible even while discs swap
    const spindlePoints = [
      new THREE.Vector2(0, 0),
      new THREE.Vector2(0.055, 0),
      new THREE.Vector2(0.055, 0.025),
      new THREE.Vector2(0.024, 0.03),
      new THREE.Vector2(0.024, 0.145),
      new THREE.Vector2(0.012, 0.165),
      new THREE.Vector2(0, 0.168),
    ];
    const spindleMesh = new THREE.Mesh(
      trackGeo(new THREE.LatheGeometry(spindlePoints, 24)),
      chromeMat,
    );
    spindleMesh.position.y = 0.09;
    turntablePivot.add(spindleMesh);

    const { colorMap, bumpMap, roughnessMap } = createVinylGrooveTextures(maxAnisotropy);
    textures.push(colorMap, bumpMap, roughnessMap);

    const vinylGroup = new THREE.Group();
    vinylGroup.position.y = 0.108;
    turntablePivot.add(vinylGroup);

    const vinylMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#FFFFFF',
        map: colorMap,
        roughness: 0.26,
        metalness: 0.06,
        clearcoat: 0.95,
        clearcoatRoughness: 0.16,
        envMapIntensity: 0.45,
        bumpMap,
        bumpScale: 0.015,
        roughnessMap,
      }),
    );

    const vinylDiscGeo = trackGeo(new THREE.CylinderGeometry(1.12, 1.12, 0.024, 64));
    const vinylOuterLipGeo = trackGeo(new THREE.TorusGeometry(1.11, 0.012, 12, 64));
    const vinylRunoutGeo = trackGeo(new THREE.TorusGeometry(0.45, 0.005, 8, 48));
    const labelCircleGeo = trackGeo(new THREE.CircleGeometry(0.39, 48));

    let activeLabelTex = createVinylLabelTexture(episode, maxAnisotropy);
    const labelMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: activeLabelTex,
        roughness: 0.55,
        metalness: 0.05,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );

    const buildVinylComposite = (targetGroup: THREE.Group) => {
      const disc = new THREE.Mesh(vinylDiscGeo, vinylMat);
      disc.castShadow = true;
      disc.receiveShadow = true;
      targetGroup.add(disc);

      const lip = new THREE.Mesh(vinylOuterLipGeo, vinylMat);
      lip.rotation.x = Math.PI / 2;
      lip.position.y = 0.008;
      targetGroup.add(lip);

      const runout = new THREE.Mesh(vinylRunoutGeo, chromeMat);
      runout.rotation.x = Math.PI / 2;
      runout.position.y = 0.013;
      targetGroup.add(runout);

      const lbl = new THREE.Mesh(labelCircleGeo, labelMat);
      lbl.rotation.x = -Math.PI / 2;
      lbl.position.y = 0.014;
      targetGroup.add(lbl);
    };

    buildVinylComposite(vinylGroup);

    const platterHitMesh = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(1.14, 1.14, 0.08, 24)),
      invisibleHitMat,
    );
    platterHitMesh.position.y = 0.02;
    platterHitMesh.userData.isPlatterDisc = true;
    vinylGroup.add(platterHitMesh);
    clickableHitMeshes.push(platterHitMesh);

    // Carried disc mesh used while the changer arm lifts a clicked disc onto the platter
    const carriedDiscGroup = new THREE.Group();
    carriedDiscGroup.visible = false;
    buildVinylComposite(carriedDiscGroup);
    jukeboxGroup.add(carriedDiscGroup);

    // 6. Articulated Robotic Disc-Changer Transfer Arm
    const changerAnchor = new THREE.Group();
    changerAnchor.position.set(CHANGER_ANCHOR_POS.x, CHANGER_ANCHOR_POS.y, CHANGER_ANCHOR_POS.z);
    jukeboxGroup.add(changerAnchor);

    const changerPedestal = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.11, 0.14, 0.12, 20)),
      chromeMat,
    );
    changerPedestal.position.y = 0.06;
    changerAnchor.add(changerPedestal);

    const changerSwivel = new THREE.Group();
    changerSwivel.position.y = 0.14;
    changerSwivel.rotation.y = Math.PI;
    changerAnchor.add(changerSwivel);

    const changerCollar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.085, 0.095, 0.07, 20)),
      brassAccentMat,
    );
    changerSwivel.add(changerCollar);

    const changerArmPivot = new THREE.Group();
    changerSwivel.add(changerArmPivot);

    // Dual telescoping chrome boom bars pointing along +Z in swivel space
    const boomRodGeo = trackGeo(new THREE.CylinderGeometry(0.016, 0.016, 1.0, 10));
    const boomLeft = new THREE.Mesh(boomRodGeo, chromeMat);
    boomLeft.rotation.x = Math.PI / 2;
    boomLeft.position.set(-0.032, 0.02, 0.5);
    changerArmPivot.add(boomLeft);

    const boomRight = new THREE.Mesh(boomRodGeo, chromeMat);
    boomRight.rotation.x = Math.PI / 2;
    boomRight.position.set(0.032, 0.02, 0.5);
    changerArmPivot.add(boomRight);

    const changerClawGroup = new THREE.Group();
    changerClawGroup.position.set(0, 0.02, 1.0);
    changerSwivel.add(changerClawGroup);

    const clawArch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.085, 0.016, 10, 18, Math.PI)),
      chromeMat,
    );
    clawArch.rotation.x = Math.PI / 2;
    clawArch.rotation.z = Math.PI;
    changerClawGroup.add(clawArch);

    const clawBeacon = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.02, 10, 10)),
      tealNeonMat,
    );
    clawBeacon.position.set(0, 0.025, 0);
    changerClawGroup.add(clawBeacon);

    // 7. Articulated Chrome S-Shaped Stylus Tonearm Assembly
    const tonearmAnchor = new THREE.Group();
    tonearmAnchor.position.set(1.22, 0.3, -0.45);
    jukeboxGroup.add(tonearmAnchor);

    const gimbalBase = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.08, 28)),
      chromeMat,
    );
    gimbalBase.position.y = 0.04;
    tonearmAnchor.add(gimbalBase);

    const gimbalPillar = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.075, 0.09, 0.22, 20)),
      darkChassisMat,
    );
    gimbalPillar.position.y = 0.16;
    tonearmAnchor.add(gimbalPillar);

    const tonearmYawGroup = new THREE.Group();
    tonearmYawGroup.position.y = 0.27;
    tonearmAnchor.add(tonearmYawGroup);

    const tonearmPitchGroup = new THREE.Group();
    tonearmYawGroup.add(tonearmPitchGroup);

    const counterweight = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.14, 24)),
      brassAccentMat,
    );
    counterweight.rotation.x = Math.PI / 2;
    counterweight.position.set(0, 0, -0.2);
    tonearmPitchGroup.add(counterweight);

    const armCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, -0.14),
      new THREE.Vector3(0, 0.01, 0.28),
      new THREE.Vector3(-0.08, 0.01, 0.64),
      new THREE.Vector3(-0.24, -0.01, 0.96),
      new THREE.Vector3(-0.34, -0.025, 1.18),
    ]);
    const armTube = new THREE.Mesh(
      trackGeo(new THREE.TubeGeometry(armCurve, 28, 0.02, 12, false)),
      chromeMat,
    );
    armTube.castShadow = true;
    tonearmPitchGroup.add(armTube);

    const headshell = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.08, 0.04, 0.16)),
      darkChassisMat,
    );
    headshell.position.set(-0.37, -0.032, 1.24);
    headshell.rotation.y = 0.34;
    tonearmPitchGroup.add(headshell);

    const stylusLed = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.018, 12, 12)),
      magentaNeonMat,
    );
    stylusLed.position.set(-0.39, -0.055, 1.28);
    tonearmPitchGroup.add(stylusLed);

    const restPost = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.025, 0.03, 0.2, 12)),
      chromeMat,
    );
    restPost.position.set(1.06, 0.39, 0.26);
    jukeboxGroup.add(restPost);

    const frontVfdBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.7, 0.04, 0.03)),
      tealNeonMat,
    );
    frontVfdBar.position.set(0, 0.28, 1.48);
    jukeboxGroup.add(frontVfdBar);

    // Initialize tonearm resting pose
    const initAngles = computeTonearmAngles(stateRef.current.isPlaying, stateRef.current.progressRatio);
    tonearmYawGroup.rotation.y = initAngles.yaw;
    tonearmPitchGroup.rotation.x = initAngles.pitch;

    // --- RENDER & ANIMATION ORCHESTRATION ---
    let frameId = 0;
    let isDisposed = false;
    let loopRunning = false;
    let renderBusy = false;
    let renderDirty = false;
    let lastTime = performance.now();

    const applyDynamicVisuals = (dt: number, elapsedSec: number, rawDt: number = dt) => {
      const {
        isPlaying: playing,
        progressRatio: prog,
        playbackSpeed: spd,
        vuAverage: vu,
        cameraPreset: preset,
        cameraTransitioning,
        hoveredSlotIndex,
        activeSlotIndex: curActiveSlot,
        transferActive,
        transferTargetSlot,
      } = stateRef.current;

      // Advance mechanical disc-changer transfer animation (~1.55s real time across GPU/SwiftShader)
      let transferPose = computeChangerTransferPose(
        1,
        computeMagazineDiscSlotPose(Math.max(0, curActiveSlot), MAGAZINE_DISC_COUNT),
      );

      if (curActiveSlot < 0) {
        transferPose = {
          ...transferPose,
          platterDiscVisible: false,
        };
      }

      if (transferActive && curActiveSlot >= 0) {
        const transferStep = Math.min(0.45, Math.max(0.016, rawDt)) / 1.55;
        stateRef.current.transferProgress = Math.min(
          1,
          stateRef.current.transferProgress + transferStep,
        );
        const slotPose = computeMagazineDiscSlotPose(transferTargetSlot, MAGAZINE_DISC_COUNT);
        transferPose = computeChangerTransferPose(stateRef.current.transferProgress, slotPose);

        if (transferPose.phase !== stateRef.current.transferPhase) {
          stateRef.current.transferPhase = transferPose.phase;
          setTransferPhase(transferPose.phase);
        }

        if (stateRef.current.transferProgress >= 1) {
          stateRef.current.transferActive = false;
          stateRef.current.transferPhase = 'idle';
          stateRef.current.postTransferHoldSec = 0;
          setTransferPhase('idle');
        }
      }

      // Brief close-up spin & needle drop hold before opening MP4 video
      if (stateRef.current.postTransferHoldSec >= 0) {
        stateRef.current.postTransferHoldSec += Math.min(0.35, Math.max(0.016, rawDt));
        if (stateRef.current.postTransferHoldSec >= 0.62) {
          stateRef.current.postTransferHoldSec = -1;
          stateRef.current.cameraFollowTransfer = false;
          if (stateRef.current.activeEpisodeId) {
            stateRef.current.onDiscTransferComplete?.(stateRef.current.activeEpisodeId);
          }
        }
      }

      if (stateRef.current.platterFocusHoldSec >= 0) {
        stateRef.current.platterFocusHoldSec += Math.min(0.35, Math.max(0.016, rawDt));
        if (stateRef.current.platterFocusHoldSec >= 0.72) {
          stateRef.current.platterFocusHoldSec = -1;
          if (stateRef.current.activeEpisodeId) {
            stateRef.current.onDiscTransferComplete?.(stateRef.current.activeEpisodeId);
          }
        }
      }

      // Position changer arm swivel, boom extension & gripper claw
      changerSwivel.rotation.y = transferPose.armAngleY;
      const reachLen = Math.max(0.22, transferPose.armReach);
      const liftY = transferPose.clawY - 0.14;
      const pitchAngle = -Math.atan2(liftY, reachLen);
      changerArmPivot.rotation.x = pitchAngle;
      changerArmPivot.scale.z = Math.hypot(reachLen, liftY);
      changerClawGroup.position.set(0, liftY + 0.02, reachLen);
      clawBeacon.visible = transferActive && curActiveSlot >= 0;

      // Show carried disc in transit before it settles onto the platter
      const showCarriedDisc = curActiveSlot >= 0 && transferActive && !transferPose.platterDiscVisible;
      carriedDiscGroup.visible = showCarriedDisc;
      if (showCarriedDisc) {
        carriedDiscGroup.position.set(
          transferPose.discPos.x,
          transferPose.discPos.y,
          transferPose.discPos.z,
        );
        carriedDiscGroup.rotation.set(
          transferPose.discRot.x,
          transferPose.discRot.y,
          transferPose.discRot.z,
        );
        const scaleProgress =
          transferPose.phase === 'reaching'
            ? 0
            : transferPose.phase === 'carrying'
              ? Math.min(1, (stateRef.current.transferProgress - 0.34) / 0.42)
              : 1;
        const discScale = 0.25 + (1 - 0.25) * scaleProgress;
        carriedDiscGroup.scale.setScalar(discScale);
      }

      // Update each magazine slot (show only populated episodes, hide active/in-transit slot)
      const populatedCount = stateRef.current.episodes.length;
      for (const slot of magazineSlots) {
        const hasEpisode = slot.index < populatedCount;
        const isCurrentOnPlatter = slot.index === curActiveSlot;
        const isBeingCarried =
          transferActive && slot.index === transferTargetSlot && transferPose.phase !== 'reaching';
        const isHovered = hasEpisode && slot.index === hoveredSlotIndex;

        slot.group.visible = hasEpisode && !(isCurrentOnPlatter && !transferActive) && !isBeingCarried;
        const targetY = slot.basePose.y + (isHovered ? 0.08 : 0);
        slot.group.position.y = THREE.MathUtils.damp(slot.group.position.y, targetY, 12, dt);
        slot.rimMat.emissiveIntensity = isHovered ? 1.45 : 0.18;
      }

      // Platter disc visibility & 33 RPM spin (also spins during post-transfer/platter focus preview)
      vinylGroup.visible = curActiveSlot >= 0 && transferPose.platterDiscVisible;
      const previewSpinActive =
        stateRef.current.postTransferHoldSec >= 0 || stateRef.current.platterFocusHoldSec >= 0;
      const spinActive =
        curActiveSlot >= 0 && (playing || previewSpinActive) && transferPose.platterDiscVisible;
      const angVel = computeVinylAngularVelocity(spinActive, spd);
      vinylGroup.rotation.y -= angVel * dt;

      // Keep tonearm lifted while changer arm places the disc, then drop stylus onto groove
      const armShouldEngage =
        curActiveSlot >= 0 && (playing || previewSpinActive) && !stateRef.current.transferActive;
      const targetArm = computeTonearmAngles(armShouldEngage, prog);
      tonearmYawGroup.rotation.y = THREE.MathUtils.damp(
        tonearmYawGroup.rotation.y,
        targetArm.yaw,
        5.5,
        dt,
      );
      tonearmPitchGroup.rotation.x = THREE.MathUtils.damp(
        tonearmPitchGroup.rotation.x,
        targetArm.pitch,
        6.5,
        dt,
      );

      // Subtle neon tube & point light reactivity
      const energy = spinActive ? 1.55 + (vu / 100) * 1.1 + Math.sin(elapsedSec * 4) * 0.15 : 1.35;
      amberNeonMat.emissiveIntensity = energy;
      magentaNeonMat.emissiveIntensity = energy * 0.92;
      amberNeonLight.intensity = spinActive ? 2.1 + (vu / 100) * 1.6 : 1.7;
      magentaNeonLight.intensity = spinActive ? 1.9 + (vu / 100) * 1.4 : 1.5;

      // Smooth damped camera tracking (during disc transfer OR preset glide)
      const camDt = isSoftwareGl ? 0.24 : dt;
      if (stateRef.current.cameraFollowTransfer && curActiveSlot >= 0) {
        const slotPose = computeMagazineDiscSlotPose(
          Math.max(0, transferTargetSlot),
          MAGAZINE_DISC_COUNT,
        );
        const followProgress = stateRef.current.transferActive
          ? stateRef.current.transferProgress
          : 1;
        const focusPose = computeDiscFocusCameraPose(followProgress, slotPose, PLATTER_REST_POS);
        const aspectScale =
          camera.aspect < 1.25
            ? Math.min(1.28, 1.32 / Math.max(0.85, camera.aspect))
            : 1;
        _camPosTarget.set(
          focusPose.pos[0],
          focusPose.pos[1],
          focusPose.pos[2] * aspectScale,
        );
        _orbitTarget.set(...focusPose.target);

        const followLambda = 7.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosTarget.x, followLambda, camDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosTarget.y, followLambda, camDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosTarget.z, followLambda, camDt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _orbitTarget.x, followLambda, camDt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _orbitTarget.y, followLambda, camDt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _orbitTarget.z, followLambda, camDt);
      } else if (cameraTransitioning) {
        const cfg = CAMERA_PRESET_TARGETS[preset];
        const aspectScale =
          (preset === 'cabina' || preset === 'vinilo') && camera.aspect < 1.25
            ? Math.min(1.28, 1.32 / Math.max(0.85, camera.aspect))
            : 1;
        _camPosTarget.set(cfg.pos[0], cfg.pos[1], cfg.pos[2] * aspectScale);
        _orbitTarget.set(...cfg.target);
        const camLambda = 10.5;
        camera.position.x = THREE.MathUtils.damp(camera.position.x, _camPosTarget.x, camLambda, camDt);
        camera.position.y = THREE.MathUtils.damp(camera.position.y, _camPosTarget.y, camLambda, camDt);
        camera.position.z = THREE.MathUtils.damp(camera.position.z, _camPosTarget.z, camLambda, camDt);
        controls.target.x = THREE.MathUtils.damp(controls.target.x, _orbitTarget.x, camLambda, camDt);
        controls.target.y = THREE.MathUtils.damp(controls.target.y, _orbitTarget.y, camLambda, camDt);
        controls.target.z = THREE.MathUtils.damp(controls.target.z, _orbitTarget.z, camLambda, camDt);

        if (
          camera.position.distanceTo(_camPosTarget) < 0.02 &&
          controls.target.distanceTo(_orbitTarget) < 0.02
        ) {
          camera.position.copy(_camPosTarget);
          controls.target.copy(_orbitTarget);
          stateRef.current.cameraTransitioning = false;
        }
      }

      controls.update();

      const armDelta =
        Math.abs(tonearmYawGroup.rotation.y - targetArm.yaw) +
        Math.abs(tonearmPitchGroup.rotation.x - targetArm.pitch);

      return (
        playing ||
        stateRef.current.transferActive ||
        stateRef.current.postTransferHoldSec >= 0 ||
        stateRef.current.platterFocusHoldSec >= 0 ||
        stateRef.current.cameraFollowTransfer ||
        stateRef.current.cameraTransitioning ||
        armDelta > 0.002
      );
    };

    function afterDraw(cb: () => void) {
      if (isDisposed) return;
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (isDisposed) return;
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function requestRender() {
      if (isDisposed || loopRunning) return;
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = requestAnimationFrame(() => {
        if (isDisposed) return;
        renderDirty = false;
        const now = performance.now();
        const rawDt = Math.max(0.001, (now - lastTime) / 1000);
        const dt = Math.min(0.1, rawDt);
        lastTime = now;
        const keepGoing = applyDynamicVisuals(dt, now / 1000, rawDt);
        renderer.render(scene, camera);
        const done = () => {
          renderBusy = false;
          if (keepGoing && !loopRunning) {
            startLoop();
          } else if (renderDirty) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    function tick() {
      if (isDisposed || !loopRunning) return;
      const now = performance.now();
      const rawDt = Math.max(0.001, (now - lastTime) / 1000);
      const dt = Math.min(0.1, rawDt);
      lastTime = now;

      const keepGoing = applyDynamicVisuals(dt, now / 1000, rawDt);
      renderer.render(scene, camera);

      if (!keepGoing) {
        loopRunning = false;
        return;
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    function startLoop() {
      if (isDisposed || loopRunning) return;
      loopRunning = true;
      lastTime = performance.now();
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // --- 3D RAYCASTING FOR CLICKING & HOVERING THE 12 PODCAST DISCS ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    let pointerDownPos = { x: 0, y: 0 };
    let lastHoverCheck = 0;

    type HitResult = { kind: 'platter' } | { kind: 'slot'; slotIdx: number } | null;

    const hitTestDiscSlot = (clientX: number, clientY: number): HitResult => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const visibleHits = clickableHitMeshes.filter((m) => m.parent?.visible !== false);
      const intersects = raycaster.intersectObjects(visibleHits, false);
      if (intersects.length === 0) return null;
      const hitObj = intersects[0].object;
      if (hitObj.userData.isPlatterDisc) {
        return { kind: 'platter' };
      }
      const slotIdx = hitObj.userData.slotIndex;
      return typeof slotIdx === 'number' ? { kind: 'slot', slotIdx } : null;
    };

    const handlePointerDown = (e: PointerEvent) => {
      pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    const handlePointerUp = (e: PointerEvent) => {
      const travel = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      if (travel > 7) return; // user was orbiting camera, not clicking a disc
      const hit = hitTestDiscSlot(e.clientX, e.clientY);
      if (!hit) return;
      if (hit.kind === 'platter') {
        const curEp =
          stateRef.current.episodes[stateRef.current.activeSlotIndex] ?? null;
        if (curEp) {
          stateRef.current.onSelectDiscEpisode(curEp);
        }
        return;
      }
      const chosenEp = stateRef.current.episodes[hit.slotIdx];
      if (!chosenEp) return;
      stateRef.current.onSelectDiscEpisode(chosenEp);
    };

    const handlePointerMove = (e: PointerEvent) => {
      const now = performance.now();
      if (now - lastHoverCheck < 40) return;
      lastHoverCheck = now;
      const hit = hitTestDiscSlot(e.clientX, e.clientY);
      const nextSlotIdx = hit?.kind === 'slot' ? hit.slotIdx : -1;
      const nextPlatter = hit?.kind === 'platter';
      if (
        nextSlotIdx !== stateRef.current.hoveredSlotIndex ||
        nextPlatter !== stateRef.current.hoveredPlatter
      ) {
        stateRef.current.hoveredSlotIndex = nextSlotIdx;
        stateRef.current.hoveredPlatter = nextPlatter;
        const ep =
          nextSlotIdx >= 0
            ? stateRef.current.episodes[nextSlotIdx] ?? null
            : nextPlatter
              ? stateRef.current.episodes[stateRef.current.activeSlotIndex] ?? null
              : null;
        setHoveredEpisode(ep);
        renderer.domElement.style.cursor = ep ? 'pointer' : 'grab';
        if (!loopRunning) requestRender();
      }
    };

    const handlePointerLeave = () => {
      if (stateRef.current.hoveredSlotIndex !== -1 || stateRef.current.hoveredPlatter) {
        stateRef.current.hoveredSlotIndex = -1;
        stateRef.current.hoveredPlatter = false;
        setHoveredEpisode(null);
        renderer.domElement.style.cursor = 'grab';
        if (!loopRunning) requestRender();
      }
    };

    renderer.domElement.addEventListener('pointerdown', handlePointerDown);
    renderer.domElement.addEventListener('pointerup', handlePointerUp);
    renderer.domElement.addEventListener('pointermove', handlePointerMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);

    // Cancel scripted camera glide immediately if user manually orbits
    const handleControlsStart = () => {
      stateRef.current.cameraTransitioning = false;
      stateRef.current.cameraFollowTransfer = false;
    };
    const handleControlsChange = () => {
      if (!loopRunning) requestRender();
    };
    controls.addEventListener('start', handleControlsStart);
    controls.addEventListener('change', handleControlsChange);

    // Expose live imperative hooks for prop changes
    sceneRefs.current.requestActiveLoop = () => {
      if (!loopRunning) startLoop();
    };
    sceneRefs.current.triggerCameraPreset = () => {
      stateRef.current.cameraTransitioning = true;
      if (!loopRunning) startLoop();
    };
    sceneRefs.current.updateLabel = (nextEp: PodcastEpisode | null) => {
      const nextTex = createVinylLabelTexture(nextEp, maxAnisotropy);
      const prev = activeLabelTex;
      activeLabelTex = nextTex;
      labelMat.map = nextTex;
      labelMat.needsUpdate = true;
      prev.dispose();
      if (!loopRunning) requestRender();
    };
    sceneRefs.current.updateMagazineSlots = (eps: PodcastEpisode[]) => {
      for (const slot of magazineSlots) {
        const ep = eps[slot.index];
        const hex = ep ? THEME_ACCENT_HEX[ep.artworkTheme] : '#FF9E2C';
        slot.labelMat.color.set(hex);
        slot.rimMat.color.set(hex);
        slot.rimMat.emissive.set(hex);
      }
      if (!loopRunning) requestRender();
    };
    sceneRefs.current.startDiscTransfer = (slotIndex: number) => {
      stateRef.current.transferTargetSlot = slotIndex;
      stateRef.current.transferProgress = 0.01;
      stateRef.current.transferActive = true;
      stateRef.current.cameraFollowTransfer = true;
      stateRef.current.cameraTransitioning = false;
      stateRef.current.postTransferHoldSec = -1;
      stateRef.current.platterFocusHoldSec = -1;
      stateRef.current.transferPhase = 'reaching';
      setTransferPhase('reaching');
      if (!loopRunning) startLoop();
    };
    sceneRefs.current.startPlatterFocus = () => {
      if (stateRef.current.transferActive) return;
      stateRef.current.cameraPreset = 'vinilo';
      stateRef.current.cameraFollowTransfer = false;
      stateRef.current.cameraTransitioning = true;
      stateRef.current.platterFocusHoldSec = 0;
      if (!loopRunning) startLoop();
    };

    // Context loss safety
    const handleContextLost = (e: Event) => {
      e.preventDefault();
      loopRunning = false;
      setWebglLost(true);
    };
    const handleContextRestored = () => {
      setWebglLost(false);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    // Resize observer
    const handleResize = () => {
      if (!container || isDisposed) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      width = w;
      height = h;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      if (!loopRunning) requestRender();
    };
    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(container);

    // Initial render
    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    renderer.render(scene, camera);
    if (stateRef.current.isPlaying) {
      startLoop();
    }

    return () => {
      isDisposed = true;
      loopRunning = false;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('pointerdown', handlePointerDown);
      renderer.domElement.removeEventListener('pointerup', handlePointerUp);
      renderer.domElement.removeEventListener('pointermove', handlePointerMove);
      renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
      controls.removeEventListener('start', handleControlsStart);
      controls.removeEventListener('change', handleControlsChange);
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      activeLabelTex.dispose();
      envTex.dispose();
      for (const t of textures) t.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="relative flex flex-col overflow-hidden rounded-2xl border border-white/12 bg-[#09070C]">
      {/* Viewport Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/8 bg-[#100D14] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2 text-[#BFB5C4]">
          <span>
            Escenario 3D · {magazineEpisodes.length}{' '}
            {magazineEpisodes.length === 1 ? 'Disco' : 'Discos'}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono text-[#FF9E2C]">
            {!episode
              ? 'Sin archivos cargados'
              : transferPhase !== 'idle'
                ? `Cargando ${episode.code} al plato`
                : isPlaying
                  ? 'En reproducción'
                  : 'En espera'}
          </span>
        </div>

        {/* Camera angle switches + Visor MP4 toggle (no backdrop-blur over WebGL) */}
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="Ángulo de cámara 3D"
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#09070C] p-0.5"
          >
            {(Object.keys(CAMERA_PRESET_TARGETS) as JukeboxCameraPreset[]).map((key) => {
              const active = cameraPreset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    stateRef.current.cameraFollowTransfer = false;
                    stateRef.current.postTransferHoldSec = -1;
                    stateRef.current.platterFocusHoldSec = -1;
                    stateRef.current.cameraTransitioning = true;
                    onSelectPreset(key);
                    sceneRefs.current.triggerCameraPreset?.(key);
                  }}
                  aria-pressed={active}
                  className={`min-h-[32px] rounded-md px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#FF9E2C] text-[#170F05]'
                      : 'text-[#BFB5C4] hover:text-white'
                  }`}
                >
                  {CAMERA_PRESET_TARGETS[key].label}
                </button>
              );
            })}
          </div>

          {onSwitchToMp4 && (
            <button
              type="button"
              onClick={onSwitchToMp4}
              className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                isVideoActive
                  ? 'border-[#2CE6C8] bg-[#0B2320] text-[#2CE6C8]'
                  : 'border-[#2CE6C8]/40 bg-[#091816] text-[#2CE6C8] hover:bg-[#0E2925]'
              }`}
            >
              <Film className="h-3.5 w-3.5 shrink-0" />
              <span>Visor MP4</span>
            </button>
          )}
        </div>
      </div>

      {/* Isolated WebGL Mount Container */}
      <div className="relative h-[320px] sm:h-[360px] w-full">
        <div
          ref={mountRef}
          data-testid="jukebox-3d-canvas"
          data-playing={isPlaying ? 'true' : 'false'}
          data-code={episode?.code ?? 'EMPTY'}
          data-magazine-count={magazineEpisodes.length}
          data-transfer-phase={transferPhase}
          data-camera-preset={cameraPreset}
          data-hovered-code={hoveredEpisode?.code ?? ''}
          title={
            hoveredEpisode
              ? `Disco ${hoveredEpisode.code} · ${hoveredEpisode.title}`
              : undefined
          }
          className="h-full w-full cursor-grab active:cursor-grabbing"
          aria-label={
            episode
              ? `Escena 3D de la jukebox con ${magazineEpisodes.length} discos reproduciendo ${episode.code}: ${episode.title}`
              : 'Escena 3D de la jukebox esperando archivos de PODCAST 2026 o MP4 local'
          }
        />

        {webglLost && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#0D0A10] p-6 text-center">
            <p className="text-sm font-semibold text-[#F5EFE6]">
              Vista 3D temporalmente suspendida
            </p>
            <p className="mt-1 text-xs text-[#9E93A6]">
              El contexto WebGL se recuperará automáticamente o puedes recargar la página.
            </p>
          </div>
        )}
      </div>

      {/* Clean Solid Bottom Caption Bar */}
      <div className="flex items-center justify-between gap-3 border-t border-white/8 bg-[#100D14] px-4 py-2 text-xs text-[#9E93A6]">
        <span className="truncate text-[#E5DCE9]">
          {hoveredEpisode
            ? `Disco ${hoveredEpisode.code} · ${hoveredEpisode.title}`
            : episode
              ? `${episode.showName} · ${episode.host}`
              : 'Conecta PODCAST 2026 o carga archivos locales'}
        </span>
        <span className="shrink-0 font-mono text-[11px] text-[#BFB5C4]">
          {magazineEpisodes.length > 0
            ? 'Haz clic en un disco o arrastra 360°'
            : 'Arrastra 360° para explorar la cabina'}
        </span>
      </div>
    </div>
  );
}
