import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assignJukeboxCode,
  AUTHORIZED_DRIVE_OWNER_EMAIL,
  buildPodcastQrUrl,
  calculateVuLevels,
  CAMERA_PRESET_TARGETS,
  clampKnobValue,
  computeChangerTransferPose,
  computeDiscFocusCameraPose,
  computeMagazineDiscSlotPose,
  computeTonearmAngles,
  computeVinylAngularVelocity,
  createLocalMediaEpisode,
  filterEpisodes,
  findEpisodeByCodeOrDriveId,
  formatFileSize,
  formatTimecode,
  inferPodcastGroupFromFolderName,
  isAdminConsoleMode,
  isAuthorizedDriveOwner,
  isLockedFolderMatch,
  isSupportedDriveMediaFile,
  isVideoEpisode,
  isVideoFileNameOrMime,
  LOCKED_DRIVE_FOLDER_NAME,
  MAGAZINE_DISC_COUNT,
  mapDriveFileToEpisode,
  parseDeepLinkParams,
  PLATTER_REST_POS,
  stripAudioExtension,
  valueToKnobAngle,
  type PodcastEpisode,
} from './jukeboxLogic';

const SAMPLE_EPISODES: PodcastEpisode[] = [
  {
    id: 'ep-1',
    code: '801-1',
    title: 'Sintetizadores de 1984',
    showName: 'Grupo 801',
    host: 'Valeria Cruz',
    description: 'Historia analógica nocturna.',
    durationSec: 42,
    category: 'Música',
    source: 'demo',
    artworkTheme: 'medianoche',
  },
  {
    id: 'ep-2',
    code: '801-2',
    title: 'Estudios de Grabación en Vinilo',
    showName: 'Grupo 802',
    host: 'Mateo Roldán',
    description: 'Prensado maestro.',
    durationSec: 125,
    category: 'Historia',
    source: 'drive',
    artworkTheme: 'drive',
    driveFileId: 'drv_abc123',
    driveWebViewLink: 'https://drive.google.com/file/d/drv_abc123/view',
  },
];

test('assignJukeboxCode maps slot indices cleanly across 801-1 to 804-4', () => {
  assert.equal(assignJukeboxCode(0), '801-1');
  assert.equal(assignJukeboxCode(3), '801-4');
  assert.equal(assignJukeboxCode(4), '802-1');
  assert.equal(assignJukeboxCode(7), '802-4');
  assert.equal(assignJukeboxCode(15), '804-4');
});

test('formatTimecode renders MM:SS and handles invalid values safely', () => {
  assert.equal(formatTimecode(0), '00:00');
  assert.equal(formatTimecode(65), '01:05');
  assert.equal(formatTimecode(754), '12:34');
  assert.equal(formatTimecode(-10), '00:00');
  assert.equal(formatTimecode(Number.NaN), '00:00');
});

test('formatFileSize formats KB and MB cleanly', () => {
  assert.equal(formatFileSize(undefined), 'Audio');
  assert.equal(formatFileSize(512 * 1024), '512 KB');
  assert.equal(formatFileSize(5.5 * 1024 * 1024), '5.5 MB');
});

test('parseDeepLinkParams extracts uppercase podcast code and driveId', () => {
  assert.deepEqual(parseDeepLinkParams('?podcast=802-2'), {
    podcastCode: '802-2',
    driveId: undefined,
  });
  assert.deepEqual(parseDeepLinkParams('?podcast=801-2&driveId=file_99'), {
    podcastCode: '801-2',
    driveId: 'file_99',
  });
  assert.deepEqual(parseDeepLinkParams(''), {
    podcastCode: undefined,
    driveId: undefined,
  });
});

test('buildPodcastQrUrl generates jukebox deep-links and Drive links accurately', () => {
  const demoUrl = buildPodcastQrUrl(SAMPLE_EPISODES[0], 'https://neonvox.app/', 'jukebox');
  assert.equal(demoUrl, 'https://neonvox.app/?podcast=801-1');

  const driveJukeboxUrl = buildPodcastQrUrl(SAMPLE_EPISODES[1], 'https://neonvox.app', 'jukebox');
  assert.equal(driveJukeboxUrl, 'https://neonvox.app/?podcast=801-2&driveId=drv_abc123');

  const driveDirectUrl = buildPodcastQrUrl(SAMPLE_EPISODES[1], 'https://neonvox.app', 'drive');
  assert.equal(driveDirectUrl, 'https://drive.google.com/file/d/drv_abc123/view');
});

test('filterEpisodes filters by source and query across title, host, and code', () => {
  assert.equal(filterEpisodes(SAMPLE_EPISODES, '', 'all').length, 2);
  assert.equal(filterEpisodes(SAMPLE_EPISODES, '', 'drive').length, 1);
  assert.equal(filterEpisodes(SAMPLE_EPISODES, 'valeria', 'all').length, 1);
  assert.equal(filterEpisodes(SAMPLE_EPISODES, '801-2', 'all')[0].id, 'ep-2');
  assert.equal(filterEpisodes(SAMPLE_EPISODES, 'inexistente', 'all').length, 0);
});

test('stripAudioExtension & mapDriveFileToEpisode parse Drive filenames cleanly', () => {
  assert.equal(stripAudioExtension('Grupo 804 - Noche de Lluvia.mp3'), 'Grupo 804 - Noche de Lluvia');
  const ep = mapDriveFileToEpisode(
    {
      id: 'f_777',
      name: 'Grupo 803 - Señales de Saturno.m4a',
      mimeType: 'audio/mp4',
      size: String(4 * 1024 * 1024),
    },
    5,
  );
  assert.equal(ep.code, '802-2');
  assert.equal(ep.showName, 'Grupo 803');
  assert.equal(ep.title, 'Señales de Saturno');
  assert.equal(ep.source, 'drive');
  assert.equal(ep.driveFileId, 'f_777');
});

test('knob clamping, angle mapping, and VU meter behavior', () => {
  assert.equal(clampKnobValue(150, 0, 100), 100);
  assert.equal(valueToKnobAngle(0, 0, 100), -135);
  assert.equal(valueToKnobAngle(50, 0, 100), 0);
  assert.equal(valueToKnobAngle(100, 0, 100), 135);

  const idleVu = calculateVuLevels(null, false, 10, 80);
  assert.deepEqual(idleVu, { left: 4, right: 4 });

  const activeVu = calculateVuLevels(new Uint8Array([180, 200, 190, 210, 160, 170, 150, 180]), true, 1, 100);
  assert.ok(activeVu.left > 50 && activeVu.right > 50);

  const found = findEpisodeByCodeOrDriveId(SAMPLE_EPISODES, { driveId: 'drv_abc123' });
  assert.equal(found?.code, '801-2');
});

test('3D tonearm kinematics, vinyl angular velocity, and camera presets', () => {
  const parked = computeTonearmAngles(false, 0.5);
  assert.ok(parked.pitch > 0);
  assert.ok(parked.yaw < 0.1);

  const startPlay = computeTonearmAngles(true, 0);
  const endPlay = computeTonearmAngles(true, 1);
  assert.ok(startPlay.pitch < 0);
  assert.ok(endPlay.yaw > startPlay.yaw);

  assert.equal(computeVinylAngularVelocity(false, 1.5), 0);
  assert.ok(computeVinylAngularVelocity(true, 1.5) > computeVinylAngularVelocity(true, 1));

  assert.ok(CAMERA_PRESET_TARGETS.cabina.pos.length === 3);
  assert.ok(CAMERA_PRESET_TARGETS.vinilo.pos.length === 3);
  assert.ok(CAMERA_PRESET_TARGETS.aguja.pos.length === 3);
});

test('16-disc magazine slot poses and 3-phase changer arm transfer kinematics', () => {
  assert.equal(MAGAZINE_DISC_COUNT, 16);
  const firstSlot = computeMagazineDiscSlotPose(0);
  const lastSlot = computeMagazineDiscSlotPose(15);
  assert.ok(firstSlot.x < 0 && lastSlot.x > 0);
  assert.ok(Math.abs(firstSlot.x + lastSlot.x) < 0.001);

  const idlePose = computeChangerTransferPose(0, firstSlot);
  assert.equal(idlePose.phase, 'idle');
  assert.equal(idlePose.platterDiscVisible, true);

  const reachingPose = computeChangerTransferPose(0.2, lastSlot);
  assert.equal(reachingPose.phase, 'reaching');
  assert.equal(reachingPose.platterDiscVisible, false);
  assert.equal(reachingPose.discPos.x, lastSlot.x);

  const carryingPose = computeChangerTransferPose(0.55, lastSlot);
  assert.equal(carryingPose.phase, 'carrying');
  assert.equal(carryingPose.platterDiscVisible, false);
  assert.ok(carryingPose.discPos.y > PLATTER_REST_POS.y + 0.3);
  assert.ok(carryingPose.discRot.z > 0 && carryingPose.discRot.z < Math.PI / 2);

  const loweringPose = computeChangerTransferPose(0.95, lastSlot);
  assert.equal(loweringPose.phase, 'lowering');
  assert.equal(loweringPose.platterDiscVisible, true);
  assert.equal(loweringPose.discPos.x, PLATTER_REST_POS.x);
  assert.equal(loweringPose.discPos.z, PLATTER_REST_POS.z);

  const camStart = computeDiscFocusCameraPose(0, lastSlot);
  const camEnd = computeDiscFocusCameraPose(1, lastSlot);
  assert.ok(camStart.pos[2] > camEnd.pos[2]);
  camEnd.pos.forEach((coord, idx) => {
    assert.ok(Math.abs(coord - CAMERA_PRESET_TARGETS.vinilo.pos[idx]) < 1e-6);
  });
  camEnd.target.forEach((coord, idx) => {
    assert.ok(Math.abs(coord - CAMERA_PRESET_TARGETS.vinilo.target[idx]) < 1e-6);
  });
});

test('locked PODCAST 2026 folder rules and single-owner authorization guard', () => {
  assert.equal(LOCKED_DRIVE_FOLDER_NAME, 'PODCAST 2026');
  assert.equal(isLockedFolderMatch('PODCAST 2026'), true);
  assert.equal(isLockedFolderMatch(' podcast 2026 '), true);
  assert.equal(isLockedFolderMatch('Mi Drive'), false);
  assert.equal(isLockedFolderMatch(null), false);

  assert.equal(isAuthorizedDriveOwner(AUTHORIZED_DRIVE_OWNER_EMAIL), true);
  assert.equal(isAuthorizedDriveOwner('  SebastianGs2012@gmail.com '), true);
  assert.equal(isAuthorizedDriveOwner('otro.usuario@gmail.com'), false);
  assert.equal(isAuthorizedDriveOwner(''), false);
  assert.equal(isAuthorizedDriveOwner(null), false);

  assert.equal(isAdminConsoleMode(''), false);
  assert.equal(isAdminConsoleMode('?podcast=801-1'), false);
  assert.equal(isAdminConsoleMode('?admin=1'), true);
  assert.equal(isAdminConsoleMode('?propietario=1'), true);

  assert.equal(inferPodcastGroupFromFolderName('801'), 'Grupo 801');
  assert.equal(inferPodcastGroupFromFolderName('Grupo 803'), 'Grupo 803');
  assert.equal(inferPodcastGroupFromFolderName('PODCAST 2026'), undefined);

  const subEp = mapDriveFileToEpisode(
    { id: 'f_sub', name: 'Episodio Demo.mp3' },
    0,
    undefined,
    '802',
  );
  assert.equal(subEp.showName, 'Grupo 802');
  assert.equal(subEp.title, 'Episodio Demo');
  assert.equal(subEp.host, 'PODCAST 2026');
  assert.equal(subEp.mediaType, 'audio');
});

test('MP4 video detection, Drive MP4 mapping, and local MP4 rockola slot creation', () => {
  assert.equal(isVideoFileNameOrMime('Grupo 801 - Concierto.mp4', 'video/mp4'), true);
  assert.equal(isVideoFileNameOrMime('Clip.MP4', ''), true);
  assert.equal(isVideoFileNameOrMime('Podcast.mp3', 'audio/mpeg'), false);
  assert.equal(stripAudioExtension('Programa 12.mp4'), 'Programa 12');

  const driveVideo = mapDriveFileToEpisode(
    {
      id: 'vid_101',
      name: 'Grupo 801 - Sesión Acústica.mp4',
      mimeType: 'video/mp4',
      size: String(18 * 1024 * 1024),
    },
    0,
  );
  assert.equal(driveVideo.code, '801-1');
  assert.equal(driveVideo.title, 'Sesión Acústica');
  assert.equal(driveVideo.mediaType, 'video');
  assert.equal(driveVideo.category, 'Drive Video MP4');
  assert.equal(isVideoEpisode(driveVideo), true);

  const localVideo = createLocalMediaEpisode(
    { name: 'Especial Nocturno - Videoclip.mp4', type: 'video/mp4', size: 4_500_000 },
    'blob:http://localhost:3000/test-mp4',
    0,
  );
  assert.equal(localVideo.code, '801-1');
  assert.equal(localVideo.showName, 'Especial Nocturno');
  assert.equal(localVideo.title, 'Videoclip');
  assert.equal(localVideo.mediaType, 'video');
  assert.equal(localVideo.isLocalUpload, true);
  assert.equal(localVideo.localMediaUrl, 'blob:http://localhost:3000/test-mp4');
  assert.equal(isVideoEpisode(localVideo), true);
  assert.equal(formatFileSize(undefined, 'video'), 'Video MP4');

  assert.equal(filterEpisodes([driveVideo, ...SAMPLE_EPISODES], 'mp4', 'all').length, 1);
});

test('Drive discovery helpers handle folder variants, uppercase extensions, octet-stream, and shortcuts', () => {
  assert.equal(isLockedFolderMatch('PODCAST_2026'), true);
  assert.equal(isLockedFolderMatch('PODCAST2026'), true);
  assert.equal(isLockedFolderMatch('Podcasts  2026'), true);

  assert.equal(isSupportedDriveMediaFile('Capsula_801.MP4', 'application/octet-stream'), true);
  assert.equal(isSupportedDriveMediaFile('Programa.MP3', ''), true);
  assert.equal(isSupportedDriveMediaFile('Clip.mov', 'video/quicktime'), true);
  assert.equal(isSupportedDriveMediaFile('jukebox-podcasts.json', 'application/json'), false);
  assert.equal(isSupportedDriveMediaFile('Subcarpeta', 'application/vnd.google-apps.folder'), false);
  assert.equal(isSupportedDriveMediaFile('Notas.pdf', 'application/pdf'), false);

  const shortcutEp = mapDriveFileToEpisode(
    {
      id: 'shortcut_1',
      name: 'Grupo 801 - Enlace de Video.MP4',
      mimeType: 'application/vnd.google-apps.shortcut',
      shortcutDetails: {
        targetId: 'real_file_99',
        targetMimeType: 'video/mp4',
      },
    },
    0,
  );
  assert.equal(shortcutEp.driveFileId, 'real_file_99');
  assert.equal(shortcutEp.id, 'drive-real_file_99');
  assert.equal(shortcutEp.mediaType, 'video');
  assert.equal(shortcutEp.title, 'Enlace de Video');
});



