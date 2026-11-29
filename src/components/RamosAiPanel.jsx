// src/components/RamosAiPanel.jsx
import React, { useState, useRef, useEffect } from 'react';
import {
  Sparkles,
  Send,
  ArrowRight,
  RotateCcw,
  Bot,
  FilePlus2,
  ClipboardList,
  CalendarCheck2,
  Megaphone,
} from 'lucide-react';
import { DOC_CATEGORIES, ROLES, BRANCH_LIST } from '../constants';

const getThisYearMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

export default function RamosAiPanel({
  user,
  scopedRequests = [],
  notices = [],
  scopedAttendance = [],
  pendingUserCount = 0,
  onNavigate,
  onOpenRequestModal,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const myReadKey = isMaster ? 'MASTER' : user.empNo || user.uid;

  const getWelcomeMessage = () => ({
    id: 'welcome',
    role: 'assistant',
    text: isMaster
      ? `안녕하세요, ${user.name} 총괄님! 실시간 인사 현황 브리핑이나 미제출 사업장 조회, 메뉴 빠른 이동을 도와드릴까요?`
      : `안녕하세요, ${user.branch} ${user.name}님! 자연어 한 줄로 서류 신청 양식을 자동 작성하거나 진행 현황을 바로 확인해 드립니다.`,
    actions: isMaster
      ? [
          { label: '오늘 대기 건 통합 브리핑', prompt: '오늘 대기 건 브리핑해줘' },
          { label: '이번 달 근태 미제출 지사 확인', prompt: '이번 달 근태 미제출 지사 알려줘' },
        ]
      : [
          {
            label: '재직증명서 자동 신청 예시',
            prompt: '김민정 대리 은행 제출용 재직증명서 2부 신청해줘',
          },
          { label: '내 지사 진행 현황 요약', prompt: '현재 진행 현황 요약해줘' },
        ],
  });

  const [messages, setMessages] = useState([getWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping]);

  // 계정 전환 시 초기 인사말 리셋
  useEffect(() => {
    setMessages([getWelcomeMessage()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid, user.empNo, user.role]);

  // 자연어에서 문서 신청 정보 스마트 추출 (MEMBER 전용)
  const parseDocRequestFromText = (rawText) => {
    const isDependent =
      rawText.includes('피부양자') ||
      rawText.includes('건강보험') ||
      rawText.includes('가족');

    const docType = isDependent ? DOC_CATEGORIES[1] : DOC_CATEGORIES[0];

    // 수량 추출 (예: "2부", "3장", "2매")
    const qtyMatch = rawText.match(/(\d+)\s*(부|장|매)/);
    const quantity = qtyMatch ? Math.min(Math.max(Number(qtyMatch[1]), 1), 20) : 1;

    // 직위 추출
    const positions = ['사원', '주임', '대리', '과장', '차장', '부장', '팀장', '반장', '소장'];
    const foundPos = positions.find((p) => rawText.includes(p)) || '';

    // 용도 추출 (예: "은행 제출용", "금융기관 제출용", "관공서 제출용", "대출용")
    let purpose = '';
    const purposeMatch = rawText.match(
      /([가-힣A-Za-z0-9]+\s*(?:제출용|제출|증빙용|신청용|대출용|비자용))/
    );
    if (purposeMatch) {
      purpose = purposeMatch[1].trim();
    } else if (rawText.includes('은행') || rawText.includes('대출')) {
      purpose = '금융기관 제출용';
    } else if (rawText.includes('관공서') || rawText.includes('법원')) {
      purpose = '관공서 제출용';
    }

    // 이름 추출 (예: "김민정님의", "김민정 대리", "이철수 사원")
    let targetName = '';
    const nameWithHonorific = rawText.match(/([가-힣]{2,4})(?:님|씨|의|\s+(?:사원|주임|대리|과장|차장|부장|팀장|반장))/);
    if (nameWithHonorific) {
      const candidate = nameWithHonorific[1];
      const stopWords = ['재직증명', '피부양자', '건강보험', '원천징수', '은행제출', '금융기관'];
      if (!stopWords.some((w) => candidate.includes(w))) {
        targetName = candidate;
      }
    }

    // 원천징수 동시 신청 여부
    const needWithholding =
      rawText.includes('원천징수') || rawText.includes('영수증');

    // 피부양자 관계 추출
    const relations = ['배우자', '자녀', '아들', '딸', '부', '모', '부모'];
    const dependentRelation = relations.find((r) => rawText.includes(r)) || '';

    return {
      docType,
      targetName,
      position: foundPos,
      purpose,
      quantity,
      needWithholding,
      dependentRelation,
    };
  };

  // 사용자 질문 분석 및 응답 생성 엔진
  const buildAssistantReply = (queryText) => {
    const q = queryText.trim();
    const lower = q.toLowerCase();

    const pendingDocs = scopedRequests.filter((r) => r.status === 'PENDING');
    const rejectedDocs = scopedRequests.filter((r) => r.status === 'REJECTED');
    const unreadNotices = notices.filter(
      (n) => !Array.isArray(n.readBy) || !n.readBy.includes(myReadKey)
    );
    const thisYm = getThisYearMonth();

    // 1. [MEMBER] 문서 신청 의도 감지 ("신청", "발급", "요청", "재직증명", "피부양자")
    if (
      !isMaster &&
      (q.includes('재직') ||
        q.includes('피부양자') ||
        q.includes('원천징수') ||
        ((q.includes('신청') || q.includes('요청') || q.includes('발급')) &&
          !q.includes('현황') &&
          !q.includes('내역')))
    ) {
      const parsed = parseDocRequestFromText(q);
      onNavigate('req-active');
      onOpenRequestModal(parsed);

      const summaryLines = [
        `📄 서류 종류: ${parsed.docType}`,
        parsed.targetName ? `👤 대상 성명: ${parsed.targetName}` : null,
        parsed.position ? `🏷️ 직위: ${parsed.position}` : null,
        parsed.purpose ? `📌 용도: ${parsed.purpose}` : null,
        ! q.includes('피부양자') ? `🔢 수량: ${parsed.quantity}부` : null,
        parsed.needWithholding ? `📎 원천징수영수증 동시 신청 체크됨` : null,
      ].filter(Boolean);

      return {
        text: `요청하신 내용을 분석해 [${parsed.docType}] 작성 창을 열었습니다!\n\n${summaryLines.join(
          '\n'
        )}\n\n사번·입사일자 등 필수 인사 정보만 마저 확인 후 접수해 주세요.`,
        navButtons: [
          {
            label: '신청 모달 다시 열기',
            onClick: () => {
              onNavigate('req-active');
              onOpenRequestModal(parsed);
            },
          },
        ],
      };
    }

    // 2. [공통] 이번 달 근태 보고 / 미제출 지사 문의
    if (q.includes('근태') || q.includes('연차') || q.includes('미제출')) {
      if (isMaster) {
        const pendingAtt = scopedAttendance.filter((r) => r.status === 'PENDING');
        const submittedBranches = new Set(
          scopedAttendance
            .filter((r) => r.targetMonth === thisYm)
            .map((r) => r.branch)
        );
        const missingBranches = BRANCH_LIST.filter((b) => !submittedBranches.has(b));

        return {
          text:
            `📊 [${thisYm}] 정기 근태·연차 보고 현황입니다.\n\n` +
            `• 본사 확인 대기: ${pendingAtt.length}건\n` +
            `• 이번 달 제출 완료: ${
              submittedBranches.size > 0
                ? Array.from(submittedBranches).join(', ')
                : '없음'
            }\n` +
            `• 미제출 사업장: ${
              missingBranches.length > 0
                ? missingBranches.join(', ')
                : '전 사업장 제출 완료 🎉'
            }`,
          navButtons: [
            {
              label: '근태 접수 · 확인 이동',
              onClick: () => onNavigate('att-upload'),
            },
          ],
        };
      } else {
        const revisionAtt = scopedAttendance.filter((r) => r.status === 'REVISION');
        const thisMonthDone = scopedAttendance.some((r) => r.targetMonth === thisYm);

        return {
          text:
            `📅 ${user.branch} 근태·연차 보고 상태입니다.\n\n` +
            `• 이번 달(${thisYm}) 제출 여부: ${
              thisMonthDone ? '제출 완료' : '아직 제출 전입니다'
            }\n` +
            `• 본사 보완 요청 건: ${revisionAtt.length}건`,
          navButtons: [
            {
              label: '근태 등록하기 이동',
              onClick: () => onNavigate('att-upload'),
            },
          ],
        };
      }
    }

    // 3. [공통] 공지사항 문의
    if (q.includes('공지')) {
      const latest = notices[0];
      return {
        text:
          unreadNotices.length > 0
            ? `📢 현재 읽지 않은 새 공지사항이 ${unreadNotices.length}건 있습니다.\n최근 공지: "${unreadNotices[0].title}"`
            : latest
            ? `모든 공지사항을 확인하셨습니다! 가장 최근 등록된 공지는 "${latest.title}" 입니다.`
            : '현재 등록된 공지사항이 없습니다.',
        navButtons: [
          { label: '공지사항 보러가기', onClick: () => onNavigate('notices') },
        ],
      };
    }

    // 4. [MASTER / MEMBER] 대기 건 브리핑 · 현황 요약 · 검색
    if (
      q.includes('브리핑') ||
      q.includes('대기') ||
      q.includes('현황') ||
      q.includes('요약') ||
      lower.includes('status')
    ) {
      if (isMaster) {
        const pendingAttCount = scopedAttendance.filter(
          (r) => r.status === 'PENDING'
        ).length;

        return {
          text:
            `📋 현재 본사 HR 통합 대기 브리핑입니다.\n\n` +
            `• 문서 발급 대기: ${pendingDocs.length}건\n` +
            `• 월별 근태 확인 대기: ${pendingAttCount}건\n` +
            `• 신규 회원 승인 대기: ${pendingUserCount}건\n\n` +
            (pendingDocs.length > 0
              ? `가장 최근 접수 문서: [${pendingDocs[0].branch}] ${pendingDocs[0].targetName} (${pendingDocs[0].docType})`
              : '현재 밀려있는 문서 발급 대기 건이 없습니다.'),
          navButtons: [
            ...(pendingDocs.length > 0
              ? [{ label: `문서 발급 (${pendingDocs.length})`, onClick: () => onNavigate('req-active') }]
              : []),
            ...(pendingAttCount > 0
              ? [{ label: `근태 확인 (${pendingAttCount})`, onClick: () => onNavigate('att-upload') }]
              : []),
            ...(pendingUserCount > 0
              ? [{ label: `가입 승인 (${pendingUserCount})`, onClick: () => onNavigate('user-approval') }]
              : []),
          ],
        };
      } else {
        const revisionAttCount = scopedAttendance.filter(
          (r) => r.status === 'REVISION'
        ).length;

        return {
          text:
            `📌 ${user.branch} 실시간 업무 현황입니다.\n\n` +
            `• 본사 발급 대기 중인 문서: ${pendingDocs.length}건\n` +
            `• 반려된 문서 신청: ${rejectedDocs.length}건\n` +
            `• 근태 보고 보완 요청: ${revisionAttCount}건\n` +
            `• 미열람 공지사항: ${unreadNotices.length}건`,
          navButtons: [
            { label: '문서 신청 현황', onClick: () => onNavigate('req-active') },
            { label: '발급 완료 내역', onClick: () => onNavigate('req-history') },
          ],
        };
      }
    }

    // 5. 대상자 이름 검색 (예: "김민정 찾아줘" 또는 이름만 입력)
    const matchedReqs = scopedRequests.filter(
      (r) => r.targetName && q.includes(r.targetName)
    );
    if (matchedReqs.length > 0) {
      const top = matchedReqs[0];
      const statusKo =
        top.status === 'COMPLETED'
          ? '발급완료'
          : top.status === 'REJECTED'
          ? '반려됨'
          : '접수·대기중';
      return {
        text: `🔍 '${top.targetName}' 임직원 관련 신청 내역 ${matchedReqs.length}건을 찾았습니다.\n\n최근 건: [${top.branch}] ${top.docType} — 상태: ${statusKo}`,
        navButtons: [
          {
            label: top.status === 'COMPLETED' ? '발급 내역으로 이동' : '접수 목록으로 이동',
            onClick: () =>
              onNavigate(top.status === 'COMPLETED' ? 'req-history' : 'req-active'),
          },
        ],
      };
    }

    // 6. 기본 안내 응답
    return {
      text: isMaster
        ? `제가 바로 도와드릴 수 있는 명령어입니다!\n• "오늘 대기 건 브리핑해줘"\n• "이번 달 근태 미제출 지사 알려줘"\n• 임직원 성명 입력 시 신청 이력 즉시 조회`
        : `아래처럼 편하게 말씀해 보세요!\n• "홍길동 대리 은행 제출용 재직증명서 1부 신청해줘"\n• "건강보험 피부양자 등재 신청할래"\n• "우리 지사 진행 현황 요약해줘"`,
    };
  };

  const triggerPrompt = (promptText) => {
    const trimmed = promptText.trim();
    if (!trimmed || isTyping) return;

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setIsTyping(true);

    setTimeout(() => {
      const reply = buildAssistantReply(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: reply.text,
          navButtons: reply.navButtons || [],
        },
      ]);
      setIsTyping(false);
    }, 320);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    triggerPrompt(input);
  };

  // 상단 퀵 액션 칩
  const quickChips = isMaster
    ? [
        { label: '대기 브리핑', icon: ClipboardList, prompt: '오늘 대기 건 브리핑해줘' },
        { label: '미제출 지사', icon: CalendarCheck2, prompt: '이번 달 근태 미제출 지사 알려줘' },
        { label: '공지 현황', icon: Megaphone, prompt: '공지사항 현황 알려줘' },
      ]
    : [
        { label: '재직증명 신청', icon: FilePlus2, prompt: '은행 제출용 재직증명서 1부 신청해줘' },
        { label: '피부양자 신청', icon: FilePlus2, prompt: '건강보험 피부양자 신청서 작성할래' },
        { label: '진행 현황', icon: ClipboardList, prompt: '현재 진행 현황 요약해줘' },
      ];

  return (
    <div className="bg-[#0B1E3B] text-white rounded-2xl p-5 shadow-lg border border-blue-900/50 flex flex-col h-[560px] sticky top-24">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between pb-3.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="p-2 bg-blue-600 rounded-xl shadow-sm">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-extrabold tracking-tight">
                Ramos AI 업무 비서
              </h3>
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="text-[11px] text-blue-200/70">
              {isMaster
                ? '실시간 대기 건 브리핑 · 미제출 지사 추적'
                : '자연어 한 줄로 문서 양식 자동 완성'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setMessages([getWelcomeMessage()])}
          title="대화 초기화"
          className="p-1.5 rounded-lg text-blue-300/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 원클릭 퀵 명령어 칩 바 */}
      <div className="flex items-center gap-1.5 py-2.5 border-b border-white/10 overflow-x-auto shrink-0">
        {quickChips.map((chip, idx) => {
          const Icon = chip.icon;
          return (
            <button
              key={idx}
              type="button"
              onClick={() => triggerPrompt(chip.prompt)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-blue-600 text-[11px] font-bold text-blue-100 hover:text-white transition shrink-0 cursor-pointer"
            >
              <Icon className="w-3 h-3 text-blue-300" />
              <span>{chip.label}</span>
            </button>
          );
        })}
      </div>

      {/* 대화 메시지 스트림 */}
      <div className="custom-scrollbar flex-1 py-3.5 pr-1 space-y-3 overflow-y-auto text-xs">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
            >
              {!isUser && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-300/80 mb-1 px-0.5">
                  <Bot className="w-3 h-3" /> Ramos AI
                </span>
              )}

              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap break-words ${
                  isUser
                    ? 'bg-blue-600 text-white font-semibold rounded-br-sm'
                    : 'bg-white/10 border border-white/10 text-blue-50 rounded-bl-sm'
                }`}
              >
                {msg.text}

                {/* 초기 추천 프롬프트 버튼 */}
                {msg.actions?.length > 0 && (
                  <div className="mt-2.5 space-y-1.5">
                    {msg.actions.map((act, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => triggerPrompt(act.prompt)}
                        className="w-full px-3 py-1.5 rounded-xl bg-white/10 hover:bg-blue-600 text-left text-[11px] font-bold text-white flex items-center justify-between transition cursor-pointer"
                      >
                        <span>{act.label}</span>
                        <ArrowRight className="w-3 h-3 shrink-0" />
                      </button>
                    ))}
                  </div>
                )}

                {/* 결과 화면 바로가기 버튼 */}
                {msg.navButtons?.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                    {msg.navButtons.map((btn, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={btn.onClick}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-500 hover:bg-blue-400 text-white text-[11px] font-extrabold transition cursor-pointer"
                      >
                        <span>{btn.label}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {isTyping && (
          <div className="flex items-center gap-1.5 text-[11px] text-blue-300/80 px-1">
            <Bot className="w-3.5 h-3.5 animate-bounce" />
            <span>데이터 확인 중...</span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* 하단 입력창 */}
      <form
        onSubmit={handleSubmit}
        className="pt-3 border-t border-white/10 flex items-center gap-2 shrink-0"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            isMaster
              ? '브리핑 요청 또는 임직원 이름 검색...'
              : '예: 김민정 대리 은행용 재직증명서 2부 신청'
          }
          className="flex-1 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 focus:border-blue-400 focus:bg-white/15 focus:outline-none text-xs text-white placeholder-blue-200/45 font-medium transition"
        />
        <button
          type="submit"
          disabled={!input.trim() || isTyping}
          className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-35 text-white transition cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
}
