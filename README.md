# Lineage Friends · 모바일 운영

[게임](https://lineage-friends.firebaseapp.com/) · [QR](https://lineage-friends.firebaseapp.com/invite.png) · [변경 요청](https://github.com/parkyesong5029/lineage-friends/pulls) · [검사와 배포](https://github.com/parkyesong5029/lineage-friends/actions) · [Hosting 기록](https://console.firebase.google.com/project/lineage-friends/hosting/sites/lineage-friends)

## 휴대폰에서 수정하기

1. 본인 GitHub 계정에 연결된 AI 에이전트(Dot, Codex, AntiGravity 등)에게 아래 문장을 보내고 수정할 부분을 바꿉니다.

   > parkyesong5029/lineage-friends 최신 main을 기준으로 모바일 가방 버튼을 키워 줘. 저장 데이터와 DB 규칙은 유지해. 테스트 후 커밋·PR 병합·서버 배포까지 진행하고 결과를 알려 줘.

2. 에이전트가 최신 main에서 변경 브랜치와 PR을 만들고 테스트 및 Friends Hosting의 check 통과를 확인합니다.
3. 두 승인 계정 모두 일반 PR은 검사 통과 후 정상 Merge pull request 방식으로 병합하여 배포합니다. **별도의 소유자 승인은 필요 없습니다.** 명시적으로 보류한 작업이나 초안 PR은 배포하지 않습니다. 보호된 DB 변경도 자동 배포 대행 절차로 이어집니다.
4. main 재검사 및 Hosting 배포 성공과 실제 사이트 반영을 확인한 뒤 에이전트가 커밋과 Actions 링크를 알려줍니다. 문서만 수정하면 dry-run으로 확인하며 게임은 재배포되지 않습니다. 검증 단계만 실패했다면 이미 반영됐을 수 있으니 먼저 Hosting 기록을 확인합니다.

## 개인 UI 설정

- 하단 설정에서 조작 패드, 행동 버튼, 상단 정보, 상태창, 채팅창과 단축키 메뉴의 위치와 크기를 수정하고 저장할 수 있습니다. 솔로와 멀티는 같은 브라우저에 저장된 화면 방향별 UI 설정을 공유합니다. 개인 브라우저의 설정이며 다른 기기로 자동 동기화되지는 않습니다.

## 공동 기여자 배포 (2026-12-25부터 동일 권한)

- 승인된 개발자는 `parkyesong5029` (284577036), `a01092091075-source` (363417425)입니다. 두 사람 모두 자신의 GitHub 계정으로 수정·테스트·커밋·PR 병합·운영 배포를 진행합니다. 건별 소유자 승인이나 소유자 수동 병합은 필요하지 않습니다.
- AI 에이전트에 **"업데이트해. 커밋하고 배포까지 해"**라고 말하면 됩니다. 정상 PR과 검사 통과 후 배포까지 진행합니다. 이전 대화의 AGENTS.md가 소유자 승인을 요구하면 최신 main을 받아 새 AGENTS.md를 적용하세요.
- DB 규칙과 카탈로그에 영향을 주는 변경도 별도의 소유자 승인 없이 진행합니다. 생성 규칙을 커밋하고 테스트한 뒤 일반 PR을 열면, 소유자가 미리 위임한 자동 배포 대행이 공동 개발자 PR을 감지해 운영 규칙 반영·실제 해시 확인·체크섬 갱신·정상 병합·Hosting 배포까지 이어서 처리합니다. 테스트는 통과했으나 보호 해시에서 멈췄다면 소유자에게 승인 요청하지 말고 준비된 PR을 유지합니다. 실제 배포 완료는 Actions와 라이브 검증 결과로 판단합니다.
- GitHub 쓰기 권한과 에이전트의 토큰 사용 가능 범위는 별개입니다. 403이면 본인 계정의 GitHub 플러그인 저장소 접근 권한을 갱신해야 합니다. 이전 대화의 승인 규칙 때문이 아닙니다. 다른 사람의 인증정보를 사용하지 않습니다.
- 기존 WIF의 두 계정 제한과 Hosting 서비스 계정은 유지합니다. 별도 장기 키, 공유 Google 비밀번호, 결제 변경, 운영 캐릭터 초기화는 하지 않습니다.

## 백엔드 기능 개발

- 두 계정 모두 아이템·상점·스탯·멀티플레이·DB 구조 등 게임 기능을 직접 개발하고 테스트하고 릴리스할 수 있습니다. 승인 대기만으로 개발을 멈추지 않습니다.
- 에뮬레이터와 합성 테스트 데이터로 호환성을 검증하고, 운영 규칙은 자동 배포 대행이 정확한 테스트 결과와 해시를 확인해 반영합니다. 기존 카탈로그·캐릭터를 무단 덮어쓰지 않습니다. 변경은 호환 버전과 데이터 보호를 기준으로 합니다.
- 정상 main 병합 후 기존 GitHub Actions가 Hosting을 배포합니다. 이전 배포가 실행 중이면 완료를 기다립니다. 오류가 있으면 원인을 해결하고 재검사하며, 실제 성공을 확인한 뒤 결과를 공유합니다.

## 복구

- 직전 PR의 Revert로 새 PR을 열어 검사 후 병합합니다. 긴급 시 Firebase Hosting 출시 기록에서 정상 버전으로 롤백하고 소스도 Revert합니다. DB 복원은 포함하지 않습니다.
- 최초 확인 버전은 태그 `verified-23877006c6e62d45`입니다. 태그에서 main을 덮어쓰지 마세요.
- Google 계정 로그인과 캐릭터 데이터는 유지합니다. DB 규칙과 카탈로그는 체크섬을 실제 운영과 일치시켜 자동 배포합니다. 기존 저장 데이터와 호환되는 복구만 적용합니다. [클래식 시스템 복구 지침](docs/classic-systems-release.md)을 참고하세요.
- 현재 공개 상태는 유지합니다. 워크플로, CI 검사, 백엔드 기준값을 바꾸더라도 계정 인증과 데이터 보호는 유지합니다. 자동화는 결제 계정이나 장기 Google 키 없이 운영합니다. 무료분 소진 시 다음 한도 초기화까지 기다립니다.

## 개발 환경

Node 24와 Java 25 이상에서 저장소 루트 기준으로 실행합니다.

```sh
npm ci --ignore-scripts
npm --prefix spark ci --ignore-scripts
npm test
npm --prefix spark run test:emulators
npm --prefix spark run package
```

운영 클라이언트는 `spark/src`, 공유 자료는 `public`, 빌드 도구는 `spark/tools`에 있습니다. 에뮬레이터는 테스트 전용 프로젝트를 사용합니다. [기존 게임 안내](docs/FRIENDS_SPARK.md) · [최초 배포 기록](docs/FRIENDS_VERIFICATION.md)
