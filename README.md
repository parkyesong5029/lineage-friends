# Lineage Friends · 모바일 운영

[게임](https://lineage-friends.firebaseapp.com/) · [QR](https://lineage-friends.firebaseapp.com/invite.png) · [변경 요청](https://github.com/parkyesong5029/lineage-friends/pulls) · [검사와 배포](https://github.com/parkyesong5029/lineage-friends/actions) · [Hosting 기록](https://console.firebase.google.com/project/lineage-friends/hosting/sites/lineage-friends)

## 휴대폰에서 수정하기

1. ChatGPT 앱의 Dot에 아래 문장을 보내고 수정할 부분을 바꿉니다.

   > Codex Cloud의 lineage-friends 환경에서 parkyesong5029/lineage-friends 최신 main을 기준으로 모바일 가방 버튼을 키워 줘. 저장 데이터와 DB 규칙은 유지해. 테스트 후 PR 링크를 보내고 병합은 기다려 줘.

2. GitHub에서 변경 파일과 Friends Hosting의 check 결과를 확인합니다. 실패했으면 같은 Dot 대화에서 수정 요청을 합니다.
3. 승인된 배포자(`parkyesong5029`, `a01092091075-source`)가 GitHub에서 Merge pull request 또는 Squash and merge를 누르면 main에서 재검사합니다. 통과 후 게임 파일 변경만 기존 주소에 게시합니다. 문서와 CI만 바꾸면 배포 연습과 운영 확인만 진행합니다. 직접 푸시와 여러 커밋의 Rebase merge는 배포하지 마세요.
4. Actions의 hosting 결과를 확인하고 게임을 새로고침합니다. 검증 단계만 실패했다면 이미 반영됐을 수 있으니 먼저 Hosting 기록을 확인합니다.

## 개인 UI 설정

- 하단 설정에서 조작 패드, 행동 버튼, 상단 정보, 상태창, 채팅창과 단축키 메뉴의 위치와 크기를 수정하고 저장할 수 있습니다. 솔로와 멀티는 같은 브라우저에 저장된 화면 방향별 UI 설정을 공유합니다. 개인 브라우저의 설정이며 다른 기기로 자동 동기화되지는 않습니다.

## 공동 기여자 배포

- 초대를 수락한 공동 기여자는 자기 GitHub 계정으로 AI 에이전트를 연결하고 변경 브랜치와 PR을 만들어야 합니다. 승인된 배포자가 검사 통과 후 main에 PR을 병합해야 Hosting 배포가 시작됩니다. 다른 계정의 병합이 허용되더라도 운영 배포 승인으로 인정되지 않습니다. GitHub Actions의 배포 승인자 확인은 계정의 고유 숫자 ID에 근거합니다.
- Google Cloud의 기존 Workload Identity Provider와 Hosting 전용 서비스 계정은 그대로 사용합니다. Cloud 측 인증 조건이 추가 배포자를 제한할 수 있으며, 인증 실패 시 관리자만 해당 사용자 ID를 검토합니다. 다른 계정, 브랜치, 저장소를 허용하지 마세요. 데이터베이스 규칙, 카탈로그, IAM 관리자 권한과 장기 키는 공유하지 않습니다.
- 새 승인자는 README만 수정한 PR을 자신의 GitHub 계정으로 검사 통과 후 병합해 Hosting 인증을 확인할 수 있습니다. 이 경우 게임은 재배포되지 않으며 Hosting dry-run과 운영 파일 검증만 수행합니다.
- 공동 기여자 초대 및 배포 승인 권한은 별도입니다. 더 이상 허용할 필요가 없으면 GitHub Settings → Collaborators에서 권한을 제거하고 승인자 목록 및 Cloud 인증 조건을 함께 점검합니다.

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
