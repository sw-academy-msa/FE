# 맞춤형 쿠폰 캠페인 교체

같은 규칙 코드의 일시정지 TARGETED 캠페인이 있으면 만들기 전에 기존 캠페인이 보관된다는 안내를 표시합니다. 생성 성공 후 목록을 다시 읽어 보관된 캠페인과 새 준비 캠페인을 표시합니다. 규칙과 시연 여부에 맞는 원래 코드가 아닌 TARGETED는 보관으로 표시하고 활성화 버튼을 숨깁니다. 기존 발급 내역은 계속 조회할 수 있습니다.

생성의 CAMPAIGN_CODE_IN_USE와 활성화의 CAMPAIGN_ARCHIVED, CAMPAIGN_DEFINITION_RETIRED는 쉬운 한국어로 이유를 표시합니다. 모르는 오류 코드는 기존 안내를 유지합니다. 쿠폰 정의 종료 시 되돌릴 수 없으며 연결된 캠페인의 추가 발급이 중단됨을 안내하고, 같은 definitionId를 쓰는 ACTIVE 캠페인 코드를 보여 줍니다. 이전 서버 응답에 definitionId가 없으면 연결 목록을 모두 확인할 수 없다고 표시합니다.

CouponService PR #20과 함께 사용합니다. 서버 선배포를 권장합니다. FE 선배포도 응답 필드 누락을 허용하므로 안전하지만 서버 반영 전 교체는 기존 오류로 실패하고 정의 연결 목록은 불완전 안내가 표시됩니다. 서버 선배포 시 이전 FE도 생성 API를 사용할 수 있으나 보관 안내와 상세 오류 문구는 없습니다. 어느 순서도 DB 마이그레이션을 요구하지 않습니다.

새 campaign_id의 발급 한도는 새로 시작하므로 같은 사람과 상품에 다시 발급할 수 있습니다. 진행 중인 대상 이벤트도 완료 시 원래 코드의 새 캠페인을 찾을 수 있습니다. 이전 발급 쿠폰, 이력, 잠금과 멱등 제약은 서버에서 유지합니다. 교체 후 새 캠페인이 준비 상태일 때 완료되는 이벤트는 기존 로직대로 발급 없이 완료될 수 있습니다.

검증은 로컬 HTTP fixture를 사용하며 운영 API를 호출하지 않습니다. `STOCKDROP_REAL_TEST=true`, `VITE_FEATURE_MEMBERSHIP_COUPON=true`로 `playwright test tests/admin-coupon-live.spec.ts --grep 쿠폰교체 --project=chromium --project=webkit-mobile`을 실행합니다. 동일 검증을 PR CI에 추가했습니다. `ADMIN_COUPON_SHOTS`를 지정하면 `7차_쿠폰교체_*.png`를 저장합니다.
