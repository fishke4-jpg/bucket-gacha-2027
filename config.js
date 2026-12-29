/* 2027 버킷가챠. 바꾸기 쉬운 값은 이 파일에 모아 둔다. */
const CONFIG = {
  storageKey: 'bucket-gacha-2027',
  tiers: ['N', 'R', 'SR', 'SSR'],
  // 등급별 가중치. 모두 1이면 남은 항목이 전부 같은 확률로 나온다.
  weights: { N: 1, R: 1, SR: 1, SSR: 1 },
  dueMin: '2027-01-01',
  dueMax: '2027-12-31',
  undatedLabel: '미정',
};

// Supabase 연결 정보. 비워 두면 온라인 저장 없이 이 브라우저에만 저장한다.
// key에는 공개용 키(sb_publishable_...)만 넣는다. secret 또는 service_role 키는 절대 넣지 말 것.
window.GACHA_ONLINE = {
  url: 'https://attwnorsgffdmnczdzyh.supabase.co',
  key: 'sb_publishable_2DZ7SVRUsY7Sra2-oF75yw_H30R5gBJ',
};
