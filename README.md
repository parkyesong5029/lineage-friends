# Lineage Friends · 모바일 운영

[게임](https://lineage-friends.firebaseapp.com/) · [QR](https://lineage-friends.firebaseapp.com/invite.png) · [변경 요청](https://github.com/parkyesong5029/lineage-friends/pulls) · [검사와 배포](https://github.com/parkyesong5029/lineage-friends/actions) · [Hosting 기록](https://console.firebase.google.com/project/lineage-friends/hosting/sites/lineage-friends)

## 휴대폰에서 수정하기

1. 본인 GitHub 계정에 연결된 AI 에이전트(Dot, Codex, AntiGravity 등)에게 아래 문장을 보내고 수정할 부분을 바꿉니다.

   > parkyesong5029/lineage-friends 최신 main을 기준으로 모바일 가방 버튼을 키워 줘. 저장 데이터와 DB 규칙은 유지해. 테스트 후 커밋·PR 병합·서버 배포까지 진행하고 결과를 알려 줘.

2. 에이전트가 최신 main에서 변경 브랜치와 PR을 만들고 테스트 및 Friends Hosting의 check 통과를 확인합니다.
3. 명시적으로 배포를 요청했고 에이전트의 인증 계정이 승인된 본인 계정이면, 에이전트가 정상적인 Merge pull request 방식으로 병합합니다. 별도의 소유자 승인은 필요하지 않습니다. 직접 main 푸시, Squash/Rebase merge, 검사 우회 및 개발 환경의 직접 배포는 금지합니다. 배포 요청이 없거나 병합 대기를 요청하면 PR에서 멈춥니다.
4. main 재검사 및 Hosting 배포 성공과 실제 사이트 반영을 확인한 뒤 에이전트가 커밋과 Actions 링크를 알려줍니다. 문서만 수정하면 dry-run으로 확인하며 게임은 재배포되지 않습니다. 검증 단계만 실패했다면 이미 반영됐을 수 있으니 먼저 Hosting 기록을 확인합니다.

## 개인 UI 설정

- 하단 설정에서 조작 패드, 행동 버튼, 상단 정보, 상태창, 채팅창과 단축키 메뉴의 위치와 크기를 수정하고 저장할 수 있습니다. 솔로와 멀티는 같은 브라우저에 저장된 화면 방향별 UI 설정을 공유합니다. 개인 브라우저의 설정이며 다른 기기로 자동 동기화되지는 않습니다.

## 공동 기여자 배포

- 승인된 배포자는 `parkyesong5029` (284577036)와 `a01092091075-source` (363417425) 두 계정입니다. 각자 자기 GitHub 계정으로 AI 에이전트를 연결하고 명시적으로 배포를 요청하면, 검사 통과 후 에이전트가 같은 계정의 권한으로 PR을 정상 병합하고 Hosting 결과까지 확인할 수 있습니다. 다른 계정 또는 봇 계정으로 병합할 수 없으며, 인증 계정이나 병합 권한을 확인할 수 없으면 PR 링크를 전달하고 멈춥니다. GitHub Actions의 배포 승인자 확인은 계정의 고유 숫자 ID에 근거합니다.
- 기존 에이전트 대화가 이전 규칙을 기억하는 경우 최신 main을 내려받고 AGENTS.md와 README.md를 다시 읽도록 요청하세요. 에이전트가 자체적으로 병합 기능을 제공하지 않는다면 승인된 본인 계정으로 GitHub에서 정상 병합하면 됩니다. 백엔드 기능도 브랜치에서 즉시 구현·테스트·PR 생성까지 진행할 수 있습니다. 보호 설정을 운영에 반영하는 단계만 별도의 소유자 검토가 필요합니다.
- Google Cloud의 기존 Workload Identity Provider와 Hosting 전용 서비스 계정은 그대로 사용합니다. Cloud 측 인증 조건이 추가 배포자를 제한할 수 있으며, 인증 실패 시 관리자만 해당 사용자 ID를 검토합니다. 다른 계정, 브랜치, 저장소를 허용하지 마세요. 데이터베이스 규칙, 카탈로그, IAM 관리자 권한과 장기 키는 공유하지 않습니다.
- 새 승인자는 README만 수정한 PR을 자신의 GitHub 계정으로 검사 통과 후 병합해 Hosting 인증을 확인할 수 있습니다. 이 경우 게임은 재배포되지 않으며 Hosting dry-run과 운영 파일 검증만 수행합니다.
- 공동 기여자 초대 및 배포 승인 권한은 별도입니다. 더 이상 허용할 필요가 없으면 GitHub Settings → Collaborators에서 권한을 제거하고 승인자 목록 및 Cloud 인증 조건을 함께 점검합니다.

## 백엔드 기능 개발

- 두 승인 계정 모두 아이템·상점·스탯·멀티플레이·DB 구조 등 요청한 기능을 별도 브랜치에서 직접 구현하고 테스트할 수 있습니다. 단순 설계나 승인 대기만으로 개발을 중단하지 않습니다.
- 기존 Firebase 프로젝트를 유지합니다. 테스트는 `demo-friends-spark` 에뮬레이터와 가상 데이터로 진행하고, 캐릭터·아이템의 호환성과 복구 계획도 검증합니다. 다른 Cloud Run 서버로 이전하거나 기존 공용 서버를 수정해 제한을 피하지 않습니다.
- 보호된 카탈로그·DB 규칙·Firebase 설정 등이 달라지면 기존 해시 검사로 병합/운영 배포가 중단될 수 있습니다. 구현·테스트·커밋·PR까지 먼저 완료하고, 정확한 변경 내용과 데이터 영향, 운영 배포에 필요한 조치를 제시합니다. 운영 백엔드 반영은 해당 계획에 대한 소유자의 명시적 승인을 받은 후 진행합니다. Hosting 전용 배포가 DB 변경까지 적용하는 것은 아닙니다.
- 일반적인 클라이언트·게임 기능 변경은 기존 검사 통과 후 두 승인 계정의 자동 배포 절차를 사용합니다. 다른 운영 배포 작업이 실행 중이면 먼저 완료를 기다립니다.

## 복구

- 직전 PR의 Revert로 새 PR을 열어 검사 후 병합합니다. 긴급 시 Firebase Hosting 출시 기록에서 정상 버전으로 롤백하고 소스도 Revert합니다. DB 복원은 포함하지 않습니다.
- 최초 확인 버전은 태그 `verified-23877006c6e62d45`입니다. 태그에서 main을 덮어쓰지 마세요.
- Google 계정 로그인과 캐릭터 데이터는 유지합니다. DB 규칙과 게임 카탈로그, Firebase 설정 변경은 해시 검사에서 중단됩니다. 별도 검토와 데이터 이전 계획이 필요합니다. 기존 전체 배포 스크립트는 일상 배포에 사용하지 않습니다.
- 개인 비공개 저장소로 유지합니다. 워크플로, CI 검사, 백엔드 기준값을 바꾸는 PR은 특히 주의해서 검토하세요. 자동화는 결제 계정이나 장기 Google 키 없이 운영합니다. 무료분 소진 시 다음 한도 초기화까지 기다립니다.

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
