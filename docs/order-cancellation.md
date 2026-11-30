# 결제 전 주문 취소

결제 화면에서 HELD 주문을 떠날 때 공통 useLeaveGuard에 취소 시트 하나를 등록한다.
토스 PAY_PROCESS_CANCELED와 USER_CANCEL 귀환도 같은 시트를 사용한다.
계속 결제는 주문을 유지하고, 취소는 POST cancellation 접수 후 checkout이 FAILED/EXPIRED가 될 때까지 최대 15초 확인한다.
취소 중에는 진행 문구를 보여주고 중복 요청을 막는다. 네트워크 오류와 지연은 같은 멱등 API로 다시 시도할 수 있다.
409는 원본 상태를 갱신하고 사유와 결제 상태 확인 동작을 제공한다. 404는 이전 서버 호환을 위해 그냥 나간다.
상품 수량과 내 쿠폰 목록을 다시 조회하고 종료된 hold를 반영한다. 늦은 checkout은 서버 version이 낮으면 무시한다.
쿠폰 발급 목록은 화면 진입 시에도 조회하므로 이벤트 처리 지연 뒤 다시 진입하면 최신 잠금 상태를 표시한다.
배송지 선택과 편집 이동은 확인하지 않는다. 새로고침과 앱 종료는 취소 API를 호출하지 않아 기존 5분 만료를 따른다.
결제 성공 귀환, 처리 중 주문, 이미 승인 요청 키를 저장한 주문에는 취소 시트를 표시하지 않는다.

검증: npm test, npm run build. HTTP fixture E2E는 STOCKDROP_REAL_TEST=true와 별도 PLAYWRIGHT_BASE_URL을 설정하고 tests/order-cancellation-live.spec.ts를 실행한다.
실제 결제와 운영 API를 호출하지 않는다.
