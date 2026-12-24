import { branchName } from '../../data/defaults';
import { won } from '../../lib/format';
import { toEn, daysEn, branchEn } from '../../lib/en';

// 외국인 고객용 한·영 장비대여계약서 (3쪽: 고객·장비·촬영정보 / 핵심 계약사항 / 서명·동의)
// 국문 계약서(ContractModal)와 같은 접수 데이터·금액 계산을 받아 그대로 씁니다.
// 장비명·구성품의 영어 줄은 자동 번역값이 들어가며, 인쇄 전 화면에서 클릭해 고칠 수 있습니다.

// 한국어 라벨 + 작은 영어 라벨
const L = ({ ko, en, sm }) => (
  <>
    <span className={`block leading-[1.15] ${sm ? 'text-[8.5px]' : 'text-[9.5px]'}`}>{ko}</span>
    <span className={`block leading-[1.1] text-muted ${sm ? 'text-[6.5px]' : 'text-[7px]'}`}>{en}</span>
  </>
);

// 고칠 수 있는 영어 줄 (저장 안 됨)
const En = ({ children, className = '' }) => (
  <span contentEditable suppressContentEditableWarning spellCheck={false}
    title="클릭해서 고칠 수 있습니다 (인쇄 전용 · 저장 안 됨)"
    className={`en-edit ${className}`}>{children}</span>
);

const TERMS = [
  ['01 장비 인수·관리', 'Equipment Acceptance and Care',
    '출고 전 구성품·외관·작동 상태를 확인합니다. 대여 중 고객 귀책으로 발생한 파손·분실은 실제 수리비 또는 합리적인 손해액을 배상합니다. 출고와 반납 때 장비 상태를 사진·영상으로 기록합니다.',
    'The included items, exterior and operation of the equipment are checked before release. For damage or loss attributable to the Renter during the rental, the Renter shall pay the actual repair cost or a reasonable amount of damages. The condition of the equipment is recorded in photos and video at release and at return.'],
  ['02 신원 확인·금지행위', 'Identity Verification and Prohibited Acts',
    '정확한 신원과 연락처를 제공해야 합니다. 장비의 무단 양도·재대여·판매·전당·담보 제공·임의 처분을 금지합니다.',
    'The Renter must provide accurate identity and contact information. Unauthorized transfer, sub-rental, sale, pawning, pledging as collateral or any other disposal of the equipment is prohibited.'],
  ['03 예약금·대여료', 'Reservation Deposit and Rental Fee',
    '예약금 100,000원은 정상 반납 및 정산 후 반환하며, 미납금·손해액 등이 있으면 적법한 범위에서 정산할 수 있습니다.',
    'The reservation deposit of KRW 100,000 is refunded after proper return and settlement. If there are unpaid amounts, damages or the like, they may be settled against the deposit to the extent permitted by law.'],
  ['04 반납·연장·연체료', 'Return, Extension and Late Fees',
    '약정 시각까지 반납하며 연장은 사전 승인·결제가 필요합니다. 미승인 지연의 연체료는 할인 전 대여료를 기준으로 산정합니다.',
    'The equipment must be returned by the agreed time, and any extension requires prior approval and payment. Late fees for unapproved delays are calculated on the basis of the rental fee before discounts.'],
  ['05 지연 시 법적 대응', 'Legal Action for Late Return',
    '무단 반납 지연 6시간 초과 시 내용증명 작성·발송 및 반환을 요구할 수 있습니다. 24시간 초과 시 사실관계에 따라 형사 고소 및 금전채권 지급명령을 신청할 수 있습니다. 반납 기한이 지난 뒤 연락이 끊기거나 출국 우려가 있으면, 24시간이 지나기 전이라도 수사기관에 신고할 수 있습니다.',
    'If an unauthorized delay in return exceeds 6 hours, the Company may send a formal notice by content-certified mail and demand return of the equipment. If it exceeds 24 hours, the Company may, depending on the facts, file a criminal complaint and apply for a court payment order for monetary claims. If the Renter becomes unreachable after the return deadline or there is concern that the Renter may leave Korea, the Company may report the matter to the investigative authorities even before 24 hours have passed.'],
  ['06 위치추적·회수', 'Location Tracking and Recovery',
    '장비 보호 및 도난·분실 예방을 위해 일부 장비 가방에 위치추적장치를 운영할 수 있습니다. 관련 법령에 따라 고지하고 필요한 범위에서만 위치정보를 이용합니다. 위치추적장치가 있는 장비는 장비 목록에 표시하며, 위치 조회는 반납 기한이 지난 뒤 연락이 닿지 않거나 도난·분실이 신고된 경우에만 합니다.',
    'To protect the equipment and prevent theft or loss, the Company may operate location-tracking devices in some equipment bags. Location information is used with notice given under applicable laws and only to the extent necessary. Equipment with a tracking device is marked on the equipment list, and its location is checked only when the Renter cannot be reached after the return deadline or when theft or loss has been reported.'],
  ['07 계약 위반 사실 고지', 'Notice of Breach of Contract',
    '중대한 계약 위반이 발생한 경우 관계 법령을 준수하고 개인 식별이 불가능한 범위에서 객관적 사실을 사업장 내부에만 공지할 수 있습니다.',
    'If a material breach of contract occurs, the Company may post the objective facts only inside its place of business, in compliance with applicable laws and only to the extent that no individual can be identified.'],
  ['전문 약관의 적용', 'Application of the Full Terms',
    '본 요약은 주요 사항 안내이며, 별도로 제공되는 「장비대여 계약사항 전문」 제1조~제15조가 계약의 일부를 구성합니다. 상충 시 관계 법령과 개별 합의에 따릅니다.',
    'This summary is a guide to the key terms. Articles 1 to 15 of the separately provided “Full Terms of Equipment Rental” form part of this agreement. In case of conflict, applicable laws and individual agreements apply.'],
  ['08 국외 반출 금지 및 출국', 'No Removal from Korea; Departure',
    '장비는 대한민국 밖으로 가지고 나갈 수 없습니다. 계약자는 대여 기간 중 출국 계획이 없음을 확인하며, 출국 일정이 생기면 출국 전에 장비를 반납해야 합니다.',
    'The equipment may not be taken out of the Republic of Korea. The Renter confirms that they have no plan to leave Korea during the rental period and, if a departure is scheduled, must return the equipment before departure.'],
  ['09 체류 정보 (외국인 고객)', 'Immigration Status (Foreign Nationals)',
    '외국인 계약자는 제출한 체류자격·체류기간·주소가 사실임을 확인합니다. 반납일 이후에도 체류기간이 6개월 이상 남아 있어야 하며, 대여 기간 중 체류자격·주소·연락처가 바뀌면 즉시 알려야 합니다. 체류기간을 확인하는 서류(외국인등록사실증명 등)는 계약일 기준 1주일(7일) 이내에 발급된 것을 제출해야 합니다.',
    'Foreign national Renters confirm that the visa status, period of stay and address they provided are true. At least 6 months of authorized stay must remain after the return date. Any change of visa status, address or contact details during the rental must be reported immediately. Documents showing the period of stay (such as the Certificate of Alien Registration) must have been issued within one week (7 days) before the contract date.'],
  ['10 장비 관리 및 반납 책임', 'Responsibility for Care and Return',
    '계약자는 대여한 장비의 분실·파손·도난·미반납 및 반납 지연에 대해 모든 책임을 집니다. 장비를 제3자에게 사용하도록 제공하거나 양도한 경우에도 계약자의 책임은 면제되지 않으며, 장비가 정상적으로 반납될 때까지 모든 책임을 부담합니다.',
    'The Renter bears full responsibility for loss, damage, theft, non-return and late return of the rented equipment. Providing the equipment to a third party for use, or transferring it, does not release the Renter from responsibility, and the Renter bears all responsibility until the equipment is properly returned.'],
  ['11 연락 유지', 'Staying Reachable',
    '계약자는 대여 기간 중 연락이 가능해야 하며, 연락처가 바뀌면 즉시 알려야 합니다. 반납 기한이 지난 뒤 연락이 닿지 않으면, 회사는 비상연락처·소속 학교나 직장에 연락하여 계약자의 소재 확인을 요청할 수 있습니다.',
    'The Renter must be reachable during the rental period and must report any change of contact details immediately. If the Renter cannot be reached after the return deadline, the Company may contact the emergency contact or the Renter’s school or workplace to ask them to confirm the Renter’s whereabouts.'],
  ['12 결제·환불', 'Payment and Refund',
    '결제는 현금·카드·계좌이체 모두 가능합니다. 단, 예약금은 반드시 계약자 본인 명의의 국내 은행 계좌에서 계좌이체로만 받습니다. 제3자 명의 계좌 입금은 받지 않으며, 환불은 계약자 본인 명의 계좌로만 합니다. 다만, 카드 결제 건은 해당 카드의 승인 취소로 환불합니다.',
    'Payment may be made in cash, by card or by bank transfer. However, the reservation deposit is accepted only by bank transfer from a Korean bank account in the Renter’s own name. Transfers from an account in a third party’s name are not accepted, and refunds are made only to an account in the Renter’s own name. Card payments, however, are refunded by cancelling the transaction on the card used.'],
  ['13 언어 및 준거법', 'Language and Governing Law',
    '이 계약서는 한국어와 영어로 작성하며, 두 내용이 다르면 한국어가 우선합니다. 이 계약에는 대한민국 법이 적용됩니다.',
    'This agreement is written in Korean and English. If the two versions differ, the Korean version prevails. This agreement is governed by the laws of the Republic of Korea.'],
];

export function ContractDocEn({ order, items, money, todayFill, fmtDT, Fill }) {
  const { listSum, total, vat, discountTotal, periodSaved, couponSaved, extraSaved } = money;
  const ref = order.refNo || order.id;

  const Chk = ({ ko, en, tight }) => (
    <label className={`inline-flex items-start gap-1 ${tight ? 'mr-1.5' : 'mr-2.5'} whitespace-nowrap align-top`}>
      <input type="checkbox" className="w-2.5 h-2.5 mt-[2px]"/>
      <span className="leading-tight">{ko}{en && <span className="block text-[7px] text-muted">{en}</span>}</span>
    </label>
  );

  const th = 'border border-line bg-[#F4F6F9] text-muted px-2 py-[3px] align-middle';
  const td = 'border border-line px-2 py-[3px] align-middle';

  // 직원 작성란 한 줄
  const SRow = ({ ko, en, children }) => (
    <div className="flex border-b border-line last:border-b-0">
      <div className="w-[72px] shrink-0 bg-[#F4F6F9] px-1.5 py-[1px] text-muted border-r border-line"><L ko={ko} en={en} sm/></div>
      <div className="flex-1 px-1.5 py-[1px] min-w-0 self-center leading-tight">{children}</div>
    </div>
  );
  const branch = (id) => id ? <><span className="block leading-tight">{branchName(id)}</span><span className="block text-[7.5px] text-muted leading-tight">{branchEn(id)}</span></> : <Fill w="95%"/>;

  // 빈 줄 채움 (양식 15줄). 구성품이 많아 한 줄이 길어지면 그만큼 빈 줄을 줄여 1쪽 안에 맞춥니다.
  const ROWS_MIN = 15;
  const tallness = items.reduce((n, r) => n + Math.max(0, r.parts.length - 1), 0);
  const blankRows = Math.max(0, ROWS_MIN - items.length - Math.ceil(tallness * 1.3));

  const discountEn = [
    periodSaved > 0 && `Long-term -${won(periodSaved)}`,
    couponSaved > 0 && `Coupon -${won(couponSaved)}`,
    extraSaved > 0 && `Extra${order.extraRate ? ` (-${order.extraRate}%)` : ''} -${won(extraSaved)}`,
  ].filter(Boolean).join(' · ');

  return (
    <div className="quote-doc bg-white text-ink px-6 md:px-9 py-7 text-[10.5px] leading-snug">
      {/* ───────── 1쪽 ───────── */}
      <div className="flex items-start justify-between pb-2.5 border-b-2 border-ink mb-3">
        <div>
          <div className="font-display font-bold text-[26px] leading-none tracking-tight">skARTe</div>
          <div className="font-mono text-[9px] tracking-[0.35em] mt-0.5">RENTAL</div>
        </div>
        <div className="text-center">
          <div className="font-display font-bold text-[22px] leading-none">장비대여계약서</div>
          <div className="font-mono text-[8.5px] tracking-widest text-muted mt-1">EQUIPMENT RENTAL AGREEMENT</div>
        </div>
        <div className="text-right font-mono text-[9px] text-muted pt-1">접수번호<br/>Booking No.<br/><span className="text-ink text-[12px] font-bold">#{ref}</span></div>
      </div>

      <div className="font-bold text-[11.5px] mb-1">계약자 / 고객 작성 / Renter (to be completed by the customer)</div>
      <table className="w-full table-fixed border border-line border-collapse mb-3">
        <colgroup><col className="w-[124px]"/><col/><col className="w-[132px]"/><col className="w-[28%]"/></colgroup>
        <tbody>
          <tr>
            <td className={th}><L ko="접수번호" en="Booking No."/></td>
            <td className={`${td} font-mono`}>#{ref}</td>
            <td className={th}><L ko="계약일 (렌탈일)" en="Contract date (rental date)"/></td>
            <td className={td}><Fill w="140px" def={todayFill} center/></td>
          </tr>
          <tr>
            <td className={th}><L ko="고객구분" en="Customer type"/></td>
            <td className={td}><Chk ko="개인" en="Individual"/><Chk ko="개인사업자" en="Sole proprietor"/><Chk ko="법인" en="Corporation"/></td>
            <td className={th}><L ko={<>성명 / 상호 <span className="text-[7.5px]">(신분증과 동일)</span></>} en="Name / Company (same as ID)"/></td>
            <td className={td}>{order.name || <Fill w="90%"/>}</td>
          </tr>
          <tr>
            <td className={th}><L ko={<>연락처 <span className="text-[7.5px]">휴대전화(본인명의)</span></>} en="Contact (mobile in own name)"/></td>
            <td className={td}>{order.contact || <Fill w="90%"/>}</td>
            <td className={th}><L ko="사업자번호" en="Business Reg. No."/></td>
            <td className={td}><Fill w="90%"/></td>
          </tr>
          <tr>
            <td className={th}><L ko="비상연락처 / 관계" en="Emergency contact / Relation"/></td>
            <td className={td}><div className="flex items-end gap-1 whitespace-nowrap"><Fill w="60%"/><span>/</span><Fill w="30%"/></div></td>
            <td className={th}><L ko="이메일" en="Email"/></td>
            <td className={td}><Fill w="90%"/></td>
          </tr>
          <tr>
            <td className={th}><L ko={<>주소 (실거주지) <span className="text-[7.5px]">국내 주소</span></>} en="Residential address in Korea"/></td>
            <td className={td}><Fill w="95%"/></td>
            <td className={th}><L ko="계약구분" en="Contract type"/></td>
            <td className={td}><Chk ko="첫계약" en="First"/><Chk ko="재계약" en="Repeat"/></td>
          </tr>
          <tr>
            <td className={th}><L ko="국적" en="Nationality"/></td>
            <td className={td}><Fill w="90%"/></td>
            <td className={th}><L ko="생년월일" en="Date of birth"/></td>
            <td className={td}><Fill w="90%"/></td>
          </tr>
          <tr>
            <td className={th}><L ko="신분증 종류" en="Type of ID"/></td>
            <td className={`${td} text-[9.5px]`} colSpan={3}>
              <div className="flex flex-wrap justify-between gap-y-1">
                <Chk ko="주민등록증" en="Resident ID Card"/><Chk ko="여권" en="Passport"/>
                <Chk ko="외국인등록증" en="Alien Registration (Residence) Card"/><Chk ko="국내거소신고증" en="Overseas Korean Resident Card"/>
                <Chk ko="외국인등록사실증명서" en="Certificate of Alien Registration"/>
              </div>
            </td>
          </tr>
          <tr>
            <td className={th}><L ko="체류자격(비자)" en="Visa status"/></td>
            <td className={td}><Fill w="90%"/></td>
            <td className={th}><L ko="체류만료일" en="Period of stay expires on"/></td>
            <td className={td}><Fill w="90%"/></td>
          </tr>
          <tr>
            <td className={th}><L ko="직장 및 학교(학과)" en="Workplace / School (major)"/></td>
            <td className={td} colSpan={3}><Fill w="97%"/></td>
          </tr>
        </tbody>
      </table>

      <div className="font-bold text-[11.5px] mb-1">대여 장비 / 직원 관리 / Rental Equipment (managed by staff)</div>
      <div className="flex gap-2 items-start">
        {/* 장비 표 + 촬영정보 (좌) */}
        <div className="flex-1 min-w-0">
          <table className="w-full table-fixed border border-line border-collapse break-words">
            <thead>
              <tr className="bg-[#F4F6F9] text-muted">
                <th className="border border-line px-1 py-1 w-7 font-normal">No.</th>
                <th className="border border-line px-1.5 py-1 text-left font-normal"><L ko="장비명 / 모델명" en="Equipment / Model"/></th>
                <th className="border border-line px-0.5 py-1 w-[44px] font-normal text-[7.5px] leading-tight">S/N·관리번호<span className="block text-[6.5px]">S/N·ID No.</span></th>
                <th className="border border-line px-0.5 py-1 w-8 font-normal"><L ko="수량" en="Qty"/></th>
                <th className="border border-line px-1.5 py-1 text-left w-[132px] font-normal"><L ko="구성품" en="Included items"/></th>
                <th className="border border-line px-1 py-1 w-[52px] font-normal"><L ko="비고" en="Notes"/></th>
              </tr>
            </thead>
            <tbody>
              {items.map((r, i) => (
                <tr key={i}>
                  <td className="border border-line px-1 py-1 text-center font-mono">{i+1}</td>
                  <td className="border border-line px-1.5 py-1">
                    {r.name}
                    <span className="block text-[8px] text-muted">{r.days}일 대여</span>
                    <En className="block text-[7.5px] leading-tight mt-0.5">{toEn(r.name)}</En>
                    <span className="block text-[7.5px] text-muted leading-tight">{daysEn(r.days)}</span>
                  </td>
                  <td className="border border-line px-0.5 py-1 text-center font-mono text-[8px] leading-tight break-all">
                    {r.sn.length ? r.sn.map((t, j) => <span key={j} className="block">{t}</span>) : <Fill w="95%" center/>}
                  </td>
                  <td className="border border-line px-1 py-1 text-center font-mono">{r.qty}</td>
                  <td className="border border-line px-1.5 py-1 text-[8px] leading-[1.4]">
                    {r.parts.length === 0 ? <span className="text-muted">—</span>
                      : r.parts.map((p, j) => (
                        <label key={j} className="flex items-start gap-1 mb-0.5 last:mb-0">
                          <input type="checkbox" className="w-2 h-2 mt-[2px] shrink-0"/>
                          <span>{p}<En className="block text-[7px] text-muted leading-tight">{toEn(p)}</En></span>
                        </label>
                      ))}
                  </td>
                  <td className="border border-line px-1 py-1"><Fill w="95%"/></td>
                </tr>
              ))}
              {Array.from({ length: blankRows }).map((_, i) => (
                <tr key={`b${i}`}>
                  <td className="border border-line px-1 py-[2px] text-center font-mono text-muted">{items.length + i + 1}</td>
                  <td className="border border-line px-1 py-[2px]"><Fill w="95%"/></td>
                  <td className="border border-line px-1 py-[2px]"><Fill w="95%" center/></td>
                  <td className="border border-line px-1 py-[2px]"><Fill w="90%" center/></td>
                  <td className="border border-line px-1 py-[2px]"><Fill w="95%"/></td>
                  <td className="border border-line px-1 py-[2px]"><Fill w="95%"/></td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="font-bold text-[11.5px] mt-3 mb-1">촬영정보 / Shooting Information</div>
          <table className="w-full table-fixed border border-line border-collapse">
            <colgroup><col className="w-[110px]"/><col/></colgroup>
            <tbody>
              <tr><td className={`${th} h-[34px] align-middle`}><L ko="촬영목적" en="Purpose of shooting"/></td><td className={td}><Fill w="97%"/></td></tr>
              <tr><td className={`${th} h-[34px] align-middle`}><L ko="촬영장소" en="Shooting location"/></td><td className={td}><Fill w="97%"/></td></tr>
            </tbody>
          </table>
        </div>

        {/* 직원 작성란 (우) */}
        <div className="w-[262px] shrink-0 border border-line text-[8.5px]">
          <div className="bg-ink text-bg text-center font-bold py-1 text-[10px] tracking-wider">직원 작성란 <span className="font-mono text-[8px]">STAFF ONLY</span></div>

          <div className="bg-[#EDEFF3] px-2 py-[3px] font-bold border-b border-line">렌탈 시 확인 / At pick-up</div>
          <SRow ko="렌탈 일시" en="Date & time">{order.startDate ? <span className="font-mono">{fmtDT(order.startDate, order.startTime)}</span> : <Fill w="95%"/>}</SRow>
          <SRow ko="렌탈 담당자" en="Staff in charge"><Fill w="95%"/></SRow>
          <SRow ko="렌탈 지점" en="Pick-up branch">{branch(order.pickupBranch)}</SRow>
          <SRow ko="출고 가방" en="Bags released"><Fill w="36px" center/> 개 <span className="text-[7.5px] text-muted">bag(s)</span></SRow>
          <SRow ko="예약금" en="Deposit"><span className="inline-block align-top mr-2 leading-tight">100,000원<span className="block text-[7px] text-muted">KRW 100,000</span></span><Chk ko="확인" en="Confirmed" tight/></SRow>
          <SRow ko="정상금액" en="Regular price"><span className="font-mono font-bold">{won(listSum)}</span></SRow>
          <SRow ko="할인" en="Discount">
            {discountTotal > 0 ? (
              <>
                <span className="font-mono font-bold">- {won(discountTotal)}</span>
                <span className="block text-[7.5px] text-muted leading-tight">{discountEn}</span>
              </>
            ) : <>종류 <span className="text-[7px] text-muted">Type</span> <Fill w="44px"/> <Fill w="24px" center/>% / <Fill w="44px" center/>원 <span className="text-[7px] text-muted">KRW</span></>}
          </SRow>
          <SRow ko="최종금액" en="Total"><span className="font-mono font-bold">{won(total)}</span> <span className="text-[7.5px] text-muted leading-tight">(VAT 포함 · 부가세 {won(vat)}) <span className="block">(incl. VAT · VAT {won(vat)})</span></span></SRow>
          <SRow ko="결제방식" en="Payment"><Chk ko="카드" en="Card" tight/><Chk ko="현금" en="Cash" tight/><Chk ko="계좌이체" en="Bank transfer" tight/></SRow>
          <SRow ko="증빙" en="Receipt"><Chk ko="현금영수증" en="Cash receipt" tight/><Chk ko="세금계산서" en="Tax invoice" tight/><Chk ko="없음" en="None" tight/></SRow>
          <div className="px-2 py-[3px] border-b border-line text-[7.5px] leading-tight">
            <Chk ko="수량·구성품" en="Qty·Items"/><Chk ko="외관" en="Exterior"/><Chk ko="작동" en="Operation"/><Chk ko="메모리/포맷" en="Memory/Format"/><Chk ko="테스트 촬영·재생" en="Test shot·Playback"/>
          </div>

          <div className="bg-[#EDEFF3] px-2 py-[3px] font-bold border-b border-line">반납 시 확인 / At return</div>
          <SRow ko="반납 예정" en="Return due">{order.returnDate ? <span className="font-mono">{fmtDT(order.returnDate, order.returnTime)}</span> : <Fill w="95%"/>}</SRow>
          <SRow ko="실제 반납" en="Actual return"><Fill w="95%" ph="20    .    .        :"/></SRow>
          <SRow ko="반납 담당자" en="Staff in charge"><Fill w="95%"/></SRow>
          <SRow ko="반납 지점" en="Return branch">{branch(order.returnBranch)}</SRow>
          <SRow ko="반납 가방" en="Bags returned"><Fill w="36px" center/> 개 <span className="text-[7.5px] text-muted">bag(s)</span></SRow>
          <SRow ko="추가금액" en="Extra charge"><Fill w="60%" center/> 원 <span className="text-[7px] text-muted">KRW</span></SRow>
          <SRow ko="반납 계좌" en="Refund account">은행 <span className="text-[7px] text-muted">Bank</span> <Fill w="40px"/> / 계좌 <span className="text-[7px] text-muted">Account</span> <Fill w="64px"/></SRow>
          <SRow ko="예금주" en="Account holder"><Fill w="95%"/></SRow>
          <div className="px-2 py-[3px] border-b border-line text-[7.5px] leading-tight">
            <Chk ko="수량·구성품" en="Qty·Items"/><Chk ko="외관" en="Exterior"/><Chk ko="작동" en="Operation"/><Chk ko="메모리" en="Memory"/><Chk ko="가방" en="Bag"/><Chk ko="이상 유무" en="Any issues"/>
          </div>

          <div className="bg-[#EDEFF3] px-2 py-[3px] font-bold border-b border-line">특이사항 (직원 기재) / Remarks (by staff)</div>
          <textarea rows={3} className="w-full px-2 py-1 outline-none bg-transparent resize-none text-[9px]"/>
        </div>
      </div>

      {/* ───────── 2쪽: 핵심 계약사항 ───────── */}
      <div className="page-break"/>
      <div className="font-bold text-[12px] mb-1">핵심 계약사항 / Key Terms <span className="font-normal text-muted text-[8.5px]">※ 계약 전 전문 15개 조항 제공·열람 및 주요 내용 설명 <span className="block">※ The full 15 articles are provided for review and the key terms are explained before signing.</span></span></div>
      <table className="w-full table-fixed border border-line border-collapse text-[8.3px] leading-[1.45]">
        <tbody>
          {Array.from({ length: Math.ceil(TERMS.length / 2) }).map((_, i) => (
            <tr key={i}>
              {[TERMS[i*2], TERMS[i*2+1]].map((t, j) => (
                <td key={j} className="border border-line px-2 py-1.5 w-1/2 align-top">
                  {t && <>
                    <span className="block font-bold text-[9px] mb-0.5">{t[0]} / {t[1]}</span>
                    <span className="block mb-1">{t[2]}</span>
                    <span className="block">{t[3]}</span>
                  </>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      {/* ───────── 3쪽: 서명·동의 ───────── */}
      <div className="page-break"/>
      <div className="font-bold text-[12px] mb-1">계약자 인수 확인 및 서명 / 고객 작성 / Renter’s Acceptance and Signature (to be completed by the customer)</div>
      <div className="border border-line mb-4">
        <div className="px-3 py-2 border-b border-line text-center text-[9.5px]">
          <span className="inline-block align-top mr-2 leading-tight">인수 전 체크<span className="block text-[7px] text-muted">Check before acceptance</span></span>
          <Chk ko="구성품 확인" en="Items checked"/><Chk ko="외관 상태" en="Exterior"/><Chk ko="작동 상태" en="Operation"/><Chk ko="메모리·포맷" en="Memory·Format"/><Chk ko="테스트 촬영·재생" en="Test shot·Playback"/>
        </div>
        <div className="px-3 py-3 border-b border-line flex items-center gap-4">
          <div className="flex-1 min-w-0 leading-relaxed text-[10.5px]">
            <p>본인은 장비 및 구성품을 인수 전 확인하고, 별도 「장비대여 계약사항 전문」(제1조~제15조)을 계약 전에 제공받거나 열람할 기회를 부여받았으며, 주요 내용을 설명받고 본 계약의 일부로 적용됨에 동의합니다.</p>
            <p className="mt-1.5">I confirm that I checked the equipment and included items before accepting them, that before signing I was provided with, or given the opportunity to review, the separate “Full Terms of Equipment Rental” (Articles 1 to 15), and that the key terms were explained to me. I agree that they apply as part of this agreement.</p>
            <span className="block mt-2"><Fill w="130px" def={todayFill} center/></span>
          </div>
          {/* 동의 따라쓰기 박스 */}
          <div className="w-[128px] h-[64px] shrink-0 border border-line flex flex-col items-center justify-center">
            <span className="text-[17px] font-bold tracking-[0.15em] text-ink opacity-[0.13] select-none leading-tight">동의합니다</span>
            <span className="text-[12px] font-bold tracking-[0.1em] text-ink opacity-[0.13] select-none leading-tight">I agree</span>
          </div>
        </div>
        <div className="px-3 py-3 flex flex-wrap items-end justify-center gap-x-10 gap-y-2">
          <span className="inline-flex items-end gap-1"><span className="leading-tight">고객 성명<span className="block text-[7px] text-muted">Customer name</span></span> <Fill w="150px" def={order.name || ''}/> <span className="text-muted leading-tight">(서명)<span className="block text-[7px]">(Signature)</span></span></span>
          <span className="inline-flex items-end gap-1"><span className="leading-tight">직원 확인<span className="block text-[7px] text-muted">Staff confirmation</span></span> <Fill w="150px"/> <span className="text-muted leading-tight">(서명)<span className="block text-[7px]">(Signature)</span></span></span>
        </div>
      </div>

      <div className="font-bold text-[12px] mb-1">개인정보동의 / Personal Information Consent</div>
      <div className="border border-line">
        <div className="px-3 py-3 border-b border-line flex items-center gap-4">
          <div className="flex-1 min-w-0 leading-relaxed text-[10.5px]">
            <p>본인은 계약 이행, 본인 확인 및 장비 회수를 위해 계약자 정보(성명, 국적, 생년월일, 신분증·체류 정보, 연락처, 이메일, 주소, 비상연락처, 직장·학교, 환불 계좌)를 계약 종료 후 1년간 수집·이용하는 데 동의합니다. 동의를 거부할 수 있으나, 이 경우 대여가 제한될 수 있습니다.</p>
            <p className="mt-1.5">I consent to the collection and use of my information as the Renter (name, nationality, date of birth, ID and immigration status information, contact number, email, address, emergency contact, workplace or school, and refund account) for the performance of this agreement, identity verification and recovery of the equipment, for 1 year after the agreement ends. I may refuse to consent, but in that case the rental may be restricted.</p>
          </div>
          <Chk ko={<b className="text-[11px]">동의합니다</b>} en="I agree"/>
        </div>
        <div className="px-3 py-3 border-b border-line flex items-center gap-4">
          <div className="flex-1 min-w-0 leading-relaxed text-[10.5px]">
            <p>본인은 06번에서 정한 경우에 한하여 장비의 위치정보가 수집·이용되는 데 동의합니다.</p>
            <p className="mt-1.5">I consent to the collection and use of the location information of the equipment only in the cases set out in Clause 06.</p>
          </div>
          <Chk ko={<b className="text-[11px]">동의합니다</b>} en="I agree"/>
        </div>
        <div className="px-3 py-4 flex flex-wrap items-end justify-center gap-x-12 gap-y-2">
          <span className="inline-flex items-end gap-1"><span className="leading-tight">성명<span className="block text-[7px] text-muted">Name</span></span> <Fill w="190px"/></span>
          <span className="inline-flex items-end gap-1"><span className="leading-tight">서명<span className="block text-[7px] text-muted">Signature</span></span> <Fill w="190px"/></span>
        </div>
      </div>

      <div className="mt-4 pt-2 border-t border-line flex items-center justify-between font-mono text-[8.5px] text-muted">
        <span className="font-bold text-ink">skARTe RENTAL</span>
        <span>CAMERA · LENS · LIGHTING · AUDIO · GRIP</span>
      </div>
    </div>
  );
}
