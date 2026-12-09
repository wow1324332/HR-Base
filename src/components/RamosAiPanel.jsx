// src/components/RamosAiPanel.jsx
import React, { useState, useRef, useEffect } from 'react';
import { collection, addDoc, updateDoc, doc, serverTimestamp } from 'firebase/firestore';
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
  Paperclip,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { db } from '../firebaseConfig';
import { uploadFileToStorage } from '../utils/storageUpload';
import { DOC_CATEGORIES, ROLES, BRANCH_LIST } from '../constants';

const AI_FILE_ACCEPT =
  'image/*,application/pdf,.pdf,.doc,.docx,.xls,.xlsx,.csv,.hwp,.hwpx,.ppt,.pptx,.txt,.zip';

const getThisYearMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
};

const getOffsetDateYmd = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
};

  // 날짜 입력 정규화 헬퍼 ("오늘", "내일", "모레" 및 "20261205", "2026.12.5" 지원)
const normalizeDateInput = (raw) => {
  const t = raw.trim();
  if (t.includes('오늘') || t.includes('당일')) return getOffsetDateYmd(0);
  if (t.includes('내일')) return getOffsetDateYmd(1);
  if (t.includes('모레')) return getOffsetDateYmd(2);

  const cleaned = t.replace(/[./\s년월]/g, '-').replace(/일/g, '').replace(/-+/g, '-').replace(/^-|-$/g, '');
  if (/^\d{8}$/.test(cleaned)) {
    return `${cleaned.slice(0, 4)}-${cleaned.slice(4, 6)}-${cleaned.slice(6, 8)}`;
  }
  const parts = cleaned.split('-');
  if (parts.length === 3 && parts[0].length === 4) {
    const y = parts[0];
    const m = parts[1].padStart(2, '0');
    const d = parts[2].padStart(2, '0');
    const numM = Number(m);
    const numD = Number(d);
    if (numM >= 1 && numM <= 12 && numD >= 1 && numD <= 31) {
      return `${y}-${m}-${d}`;
    }
  }
  return null;
};

// 서류 종류별 질문 스텝 정의
const EMPLOYMENT_STEPS = [
  {
    key: 'branch',
    condition: (d) => d.isMasterIntake === true,
    question: '어느 **사업장** 소속 임직원의 서류인가요?',
    quickReplies: BRANCH_LIST,
  },
  { key: 'targetName', question: '발급 대상 임직원의 **성명**을 알려주세요.' },
  { key: 'targetEmpNo', question: (d) => `${d.targetName} 님의 **사번**을 입력해 주세요.` },
  { key: 'department', question: (d) => `${d.targetName} 님의 **소속 부서**는 어디인가요?` },
  { key: 'position', question: (d) => `${d.targetName} 님의 **직위**(예: 사원, 대리, 과장)를 알려주세요.` },
  { key: 'joinDate', question: '임직원의 **입사일자**를 알려주세요. (예: 2022-03-02 또는 20220302)', type: 'date' },
  { key: 'birthDate', question: '임직원의 **생년월일**을 알려주세요. (예: 1992-07-15 또는 19920715)', type: 'date' },
  { key: 'purpose', question: '재직증명서의 **사용 용도**는 무엇인가요? (예: 은행 제출용, 관공서 제출용)' },
  { key: 'quantity', question: '발급 **신청 수량(부)**을 숫자로 알려주세요. (기본 1부)', type: 'number' },
  {
    key: 'needWithholding',
    question: '**원천징수영수증**도 함께 발급 신청하시겠어요? (네 / 아니오)',
    type: 'boolean',
    quickReplies: ['네, 함께 신청할게요', '아니오, 괜찮습니다'],
  },
  {
    key: 'withholdingYear',
    condition: (d) => d.needWithholding === true,
    question: '원천징수영수증 **발급 대상 귀속연도**를 알려주세요. (예: 2025)',
  },
  {
    key: 'withholdingQty',
    condition: (d) => d.needWithholding === true,
    question: '원천징수영수증 **신청 수량(부)**을 알려주세요. (예: 1)',
    type: 'number',
  },
{
    key: 'desiredDate',
    question: '이 서류가 언제까지 필요한지 **희망 처리일**을 알려주세요! (버튼 선택 또는 YYYY-MM-DD 입력)',
    type: 'futureDate',
    quickReplies: ['오늘 당일', '내일까지', '모레까지'],
  },
  {
    key: 'memo',
    question: '본사에 전달할 **추가 메모**가 있다면 적어주세요. (없으면 "없음" 입력)',
    quickReplies: ['없음'],
  },
];

const DEPENDENT_STEPS = [
  {
    key: 'branch',
    condition: (d) => d.isMasterIntake === true,
    question: '어느 **사업장** 소속 임직원의 서류인가요?',
    quickReplies: BRANCH_LIST,
  },
  { key: 'targetName', question: '신청 임직원 본인의 **성명**을 알려주세요.' },
  { key: 'targetEmpNo', question: (d) => `${d.targetName} 님의 **사번**을 입력해 주세요.` },
  { key: 'department', question: (d) => `${d.targetName} 님의 **소속 부서**는 어디인가요?` },
  { key: 'joinDate', question: '임직원의 **입사일자**를 알려주세요. (예: 2021-05-10 또는 20210510)', type: 'date' },
  { key: 'dependentName', question: '새로 등재할 **피부양자의 성명**을 알려주세요.' },
  {
    key: 'dependentRelation',
    question: (d) => `${d.dependentName} 님은 임직원과 어떤 **관계**인가요? (예: 배우자, 자녀, 부, 모)`,
    quickReplies: ['배우자', '자녀', '부', '모'],
  },
  {
    key: 'dependentRrn',
    question: '피부양자의 **주민등록번호**를 하이픈(-) 포함하여 입력해 주세요.',
  },
  {
    key: 'evidenceFile',
    question:
      '필수 증빙 서류인 **가족관계증명서(상세)** 파일을 아래 버튼으로 첨부해 주세요. (PDF·문서·이미지 / 20MB 이하)',
    type: 'file',
  },
{
    key: 'desiredDate',
    question: '이 서류가 언제까지 필요한지 **희망 처리일**을 알려주세요! (버튼 선택 또는 YYYY-MM-DD 입력)',
    type: 'futureDate',
    quickReplies: ['오늘 당일', '내일까지', '모레까지'],
  },
  {
    key: 'memo',
    question: '본사에 전달할 **추가 메모**가 있다면 적어주세요. (없으면 "없음" 입력)',
    quickReplies: ['없음'],
  },
];

export default function RamosAiPanel({
  user,
  scopedRequests = [],
  notices = [],
  scopedAttendance = [],
  pendingUserCount = 0,
  surveys = [],
  surveyResponses = [],
  onNavigate,
}) {
  const isMaster = user.role === ROLES.MASTER;
  const myReadKey = isMaster ? 'MASTER' : user.empNo || user.uid;

  const getWelcomeMessage = () => ({
    id: 'welcome',
    role: 'assistant',
    text: isMaster
      ? `안녕하세요, ${user.name} 총괄님! 실시간 인사 현황 브리핑이나 미제출 사업장 조회, 임직원 신청 이력 검색을 도와드릴까요?`
      : `안녕하세요, ${user.branch} ${user.name}님! 서류 발급이 필요하시면 "홍길동 님의 재직증명서 발급해줘"처럼 말씀해 주세요. 제가 필요한 정보를 하나씩 여쭤보고 접수까지 직접 완료해 드립니다!`,
    actions: isMaster
      ? [
          { label: '오늘 대기 건 통합 브리핑', prompt: '오늘 대기 건 브리핑해줘' },
          { label: '이번 달 근태 미제출 지사 확인', prompt: '이번 달 근태 미제출 지사 알려줘' },
        ]
      : [
          { label: '재직증명서 대화형 접수 시작', prompt: '재직증명서 발급 신청해줘' },
          { label: '피부양자 등재 대화형 접수 시작', prompt: '건강보험 피부양자 등재 신청해줘' },
          { label: '내 지사 진행 현황 요약', prompt: '현재 진행 현황 요약해줘' },
        ],
  });

  const [messages, setMessages] = useState([getWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [isTyping, setIsTyping] = useState(false);

  // 대화형 문서 접수 세션 상태 (null이면 일반 대화 모드)
  // { docType, draft: {}, currentStepKey, awaitingConfirm: false, submitting: false }
  const [intakeSession, setIntakeSession] = useState(null);
  // [MASTER 전용] 대화형 대기 문서 발급·승인 처리 세션
  // { targetReq, files: [], step: 'SELECT' | 'UPLOAD_OR_CONFIRM', processing: false }
  const [issueSession, setIssueSession] = useState(null);

  const bottomRef = useRef(null);
  const chatFileInputRef = useRef(null);
  const masterIssueFileRef = useRef(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isTyping, intakeSession]);

  // 계정 전환 시 대화 및 진행 중인 접수 세션 초기화
  useEffect(() => {
    setIntakeSession(null);
    setIssueSession(null);
    setMessages([getWelcomeMessage()]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.uid, user.empNo, user.role]);

  const appendAssistantMsg = (msgObj) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'assistant',
        ...msgObj,
      },
    ]);
  };

  // 첫 문장에서 이미 언급된 정보 추출 (추출된 값은 다시 묻지 않고 건너뜀!)
  const extractInitialDraft = (rawText) => {
    const isDependent =
      rawText.includes('피부양자') || rawText.includes('건강보험');
    const docType = isDependent ? DOC_CATEGORIES[1] : DOC_CATEGORIES[0];

    const draft = {};

    // 직위 추출
    const positions = ['사원', '주임', '대리', '과장', '차장', '부장', '팀장', '반장', '소장', '이사'];
    const foundPos = positions.find((p) => rawText.includes(p));
    if (foundPos && !isDependent) draft.position = foundPos;

    // 이름 추출 (예: "홍길동님의", "홍길동 님", "홍길동 대리", "홍길동 재직증명서")
    const namePatterns = [
      /([가-힣]{2,4}?)\s*(?:님|씨)/,
      /([가-힣]{2,4}?)\s+(?:사원|주임|대리|과장|차장|부장|팀장|반장|소장|이사)/,
      /([가-힣]{2,4}?)(?:의|\s+)\s*(?:재직증명|건강보험|피부양자)/,
    ];
    const stopWords = [
      '재직증명', '피부양자', '건강보험', '원천징수', '은행제출', '금융기관', '관공서',
      '새로', '신규', '빠른', '긴급', '지금', '바로', '오늘', '본사', '지사', '우리',
    ];
    for (const regex of namePatterns) {
      const m = rawText.match(regex);
      if (m && m[1] && !stopWords.some((w) => m[1].includes(w))) {
        draft.targetName = m[1];
        break;
      }
    }

    if (!isDependent) {
      // 수량 추출 ("2부", "3통", "2장")
      const qtyMatch = rawText.match(/(\d+)\s*(?:부|통|장|매)/);
      if (qtyMatch) {
        draft.quantity = Math.min(Math.max(Number(qtyMatch[1]), 1), 20);
      }

      // 용도 추출
      const purposeMatch = rawText.match(
        /([가-힣A-Za-z0-9]+\s*(?:제출용|증빙용|대출용|비자용))/
      );
      if (purposeMatch) {
        draft.purpose = purposeMatch[1].trim();
      } else if (rawText.includes('은행')) {
        draft.purpose = '은행 제출용';
      } else if (rawText.includes('관공서') || rawText.includes('법원')) {
        draft.purpose = '관공서 제출용';
      }

      // 원천징수 동시 언급 시
      if (rawText.includes('원천징수')) {
        draft.needWithholding = true;
      }
    } else {
      const relations = ['배우자', '자녀', '부', '모'];
      const rel = relations.find((r) => rawText.includes(r));
      if (rel) draft.dependentRelation = rel;
    }

    return { docType, draft };
  };

  // 현재 draft 상태에서 아직 채워지지 않은 다음 질문 스텝 찾기
  const findNextMissingStep = (docType, draft) => {
    const steps = docType === DOC_CATEGORIES[0] ? EMPLOYMENT_STEPS : DEPENDENT_STEPS;
    for (const step of steps) {
      if (step.condition && !step.condition(draft)) continue;
      const val = draft[step.key];
      if (val === undefined || val === null || val === '') {
        return step;
      }
    }
    return null;
  };

  // 최종 확인 요약 텍스트 생성
  const buildConfirmSummary = (docType, draft) => {
    if (docType === DOC_CATEGORIES[0]) {
      return (
        `모든 정보가 준비되었습니다! 아래 내용으로 본사에 접수할까요?\n\n` +
        `• 서류: ${docType}\n` +
        `• 대상자: ${draft.targetName} (${draft.targetEmpNo}) · ${draft.department} / ${draft.position}\n` +
        `• 입사일 / 생년월일: ${draft.joinDate} / ${draft.birthDate}\n` +
        `• 용도 / 수량: ${draft.purpose} (${draft.quantity}부)\n` +
        `• 원천징수 동시신청: ${
          draft.needWithholding
            ? `신청함 (${draft.withholdingYear}년 · ${draft.withholdingQty}부)`
            : '미신청'
        }\n` +
        `• 희망 처리 기한: ${draft.desiredDate}\n` +
        `• 전달 메모: ${draft.memo === '없음' ? '-' : draft.memo}`
      );
    }
    return (
      `모든 정보가 준비되었습니다! 아래 내용으로 본사에 접수할까요?\n\n` +
      `• 서류: ${docType}\n` +
      `• 신청 임직원: ${draft.targetName} (${draft.targetEmpNo}) · ${draft.department}\n` +
      `• 입사일자: ${draft.joinDate}\n` +
      `• 등재 피부양자: ${draft.dependentName} (${draft.dependentRelation})\n` +
      `• 증빙 첨부: ${draft.evidenceFile?.name || '첨부 완료'}\n` +
      `• 희망 처리 기한: ${draft.desiredDate}\n` +
      `• 전달 메모: ${draft.memo === '없음' ? '-' : draft.memo}`
    );
  };

  // 실제로 Firestore 'hr_requests'에 문서 신청 저장!
  const submitIntakeToFirestore = async (sessionToSubmit) => {
    if (!sessionToSubmit || sessionToSubmit.submitting) return;
    const { docType, draft } = sessionToSubmit;
    const isEmploymentCert = docType === DOC_CATEGORIES[0];

    setIntakeSession((prev) => (prev ? { ...prev, submitting: true } : null));
    setIsTyping(true);

    try {
      let uploadedEvidence = null;
      if (!isEmploymentCert && draft.evidenceFile?.rawFile) {
        uploadedEvidence = await uploadFileToStorage(
          draft.evidenceFile.rawFile,
          `evidence_docs/${user.branch}`
        );
      }
      const cleanMemo = draft.memo === '없음' ? '' : (draft.memo || '').trim();
      const summaryPurpose = isEmploymentCert
        ? draft.purpose.trim()
        : `피부양자 등재 (${draft.dependentName.trim()} · ${draft.dependentRelation.trim()})`;

      await addDoc(collection(db, 'hr_requests'), {
        docType,
        targetName: draft.targetName.trim(),
        targetEmpNo: draft.targetEmpNo.trim(),
        joinDate: draft.joinDate,
        department: draft.department.trim(),
        desiredDate: draft.desiredDate,
        position: isEmploymentCert ? draft.position.trim() : '',
        birthDate: isEmploymentCert ? draft.birthDate : '',
        purpose: summaryPurpose,
        quantity: isEmploymentCert ? Number(draft.quantity) || 1 : 1,
        needWithholding: isEmploymentCert ? Boolean(draft.needWithholding) : false,
        withholdingYear:
          isEmploymentCert && draft.needWithholding
            ? String(draft.withholdingYear).replace(/[^0-9]/g, '') || String(new Date().getFullYear() - 1)
            : '',
        withholdingQty:
          isEmploymentCert && draft.needWithholding
            ? Number(draft.withholdingQty) || 1
            : 0,
        dependentName: !isEmploymentCert ? draft.dependentName.trim() : '',
        dependentRrn: !isEmploymentCert ? draft.dependentRrn.trim() : '',
        dependentRelation: !isEmploymentCert ? draft.dependentRelation.trim() : '',
        evidenceFileName: uploadedEvidence ? uploadedEvidence.name : null,
        evidenceFileDataUrl: uploadedEvidence ? uploadedEvidence.url : null,
        memo: cleanMemo,
        requesterUid: user.uid,
        requesterName: user.name,
        branch: draft.branch || user.branch,
        status: 'PENDING',
        issuedFiles: [],
        fileName: null,
        fileDataUrl: null,
        masterComment: '',
        createdAt: serverTimestamp(),
        createdAtClient: Date.now(),
      });

      setIntakeSession(null);
      setIsTyping(false);

      appendAssistantMsg({
        text: `✅ [${draft.targetName} 님 - ${docType}] 접수가 본사로 정상 완료되었습니다!\n\n본사 HR 총괄 검토 후 발급이 완료되면 내역에서 파일을 다운로드하실 수 있습니다.`,
        navButtons: [
          {
            label: '접수 현황 보드에서 확인하기',
            onClick: () => onNavigate('req-active'),
          },
        ],
      });
    } catch (err) {
      console.error(err);
      setIsTyping(false);
      setIntakeSession((prev) => (prev ? { ...prev, submitting: false } : null));
      appendAssistantMsg({
        text: '⚠️ 접수 저장 중 네트워크 오류가 발생했습니다. 잠시 후 다시 [접수하기]를 눌러주세요.',
      });
    }
  };

  // 대화형 접수 진행 중일 때 사용자의 답변 처리
  const handleIntakeStepAnswer = (answerText) => {
    if (!intakeSession) return;

    // 취소 명령어 체크
    if (['취소', '그만', '중단', '닫기'].includes(answerText.trim())) {
      setIntakeSession(null);
      appendAssistantMsg({
        text: '진행 중이던 서류 접수를 취소했습니다. 다른 도움이 필요하시면 언제든 말씀해 주세요!',
      });
      return;
    }

    // 최종 확인 대기 상태에서 대답한 경우
    if (intakeSession.awaitingConfirm) {
      const posWords = ['네', '예', '응', '접수', '확인', '좋아', '진행', '네, 바로 접수할게요'];
      if (posWords.some((w) => answerText.includes(w))) {
        submitIntakeToFirestore(intakeSession);
      } else {
        setIntakeSession(null);
        appendAssistantMsg({
          text: '접수를 취소했습니다. 처음부터 다시 신청하시려면 말씀해 주세요.',
        });
      }
      return;
    }

    const steps =
      intakeSession.docType === DOC_CATEGORIES[0] ? EMPLOYMENT_STEPS : DEPENDENT_STEPS;
    const currentStep = steps.find((s) => s.key === intakeSession.currentStepKey);
    if (!currentStep) return;

    let parsedVal = answerText.trim();

    // 타입별 유효성 검증 및 자동 변환
    if (currentStep.type === 'date' || currentStep.type === 'futureDate') {
      const normalized = normalizeDateInput(parsedVal);
      if (!normalized) {
        appendAssistantMsg({
          text: '날짜 형식을 인식하지 못했어요. **오늘/내일** 또는 **YYYY-MM-DD (예: 2026-12-05)** 형태로 알려주세요!',
          quickReplies: currentStep.quickReplies || null,
        });
        return;
      }
      if (currentStep.type === 'futureDate' && normalized < getOffsetDateYmd(0)) {
        appendAssistantMsg({
          text: '희망 처리일은 **오늘 이후 날짜**로만 지정할 수 있어요. 다시 선택해 주세요!',
          quickReplies: currentStep.quickReplies || null,
        });
        return;
      }
      parsedVal = normalized;
    } else if (currentStep.type === 'number') {
      const num = parseInt(parsedVal.replace(/[^0-9]/g, ''), 10);
      if (!num || num < 1 || num > 20) {
        appendAssistantMsg({
          text: '수량은 **1~20 사이의 숫자**로 입력해 주세요. (예: 1 또는 2부)',
        });
        return;
      }
      parsedVal = num;
    } else if (currentStep.type === 'boolean') {
      const yesList = ['네', '예', '응', '함께', '신청', '같이', 'ㅇㅇ', 'y', 'yes'];
      const noList = ['아니', '안', '괜찮', '미신청', '필요없', 'ㄴㄴ', 'n', 'no'];
      if (yesList.some((w) => parsedVal.toLowerCase().includes(w)) && !noList.some((w) => parsedVal.toLowerCase().includes(w))) {
        parsedVal = true;
      } else if (noList.some((w) => parsedVal.toLowerCase().includes(w))) {
        parsedVal = false;
      } else {
        appendAssistantMsg({
          text: '**"네"** 또는 **"아니오"**로 답변해 주세요!',
          quickReplies: ['네, 함께 신청할게요', '아니오, 괜찮습니다'],
        });
        return;
      }
    } else if (currentStep.type === 'file') {
      appendAssistantMsg({
        text: '말풍선 안의 **[파일 선택하기]** 버튼을 눌러 가족관계증명서(상세) 파일을 업로드해 주세요!',
        needFileUpload: true,
      });
      return;
    }

    // 값 반영 후 다음 누락 질문 탐색
    const nextDraft = {
      ...intakeSession.draft,
      [currentStep.key]: parsedVal,
    };

    const nextStep = findNextMissingStep(intakeSession.docType, nextDraft);

    if (nextStep) {
      const qText =
        typeof nextStep.question === 'function'
          ? nextStep.question(nextDraft)
          : nextStep.question;

      setIntakeSession({
        ...intakeSession,
        draft: nextDraft,
        currentStepKey: nextStep.key,
        awaitingConfirm: false,
      });

      appendAssistantMsg({
        text: qText,
        quickReplies: nextStep.quickReplies || null,
        needFileUpload: nextStep.type === 'file',
        canCancelIntake: true,
      });
    } else {
      // 모든 필수 항목 수집 완료 -> 최종 확인 단계로 전환
      setIntakeSession({
        ...intakeSession,
        draft: nextDraft,
        currentStepKey: null,
        awaitingConfirm: true,
      });

      appendAssistantMsg({
        text: buildConfirmSummary(intakeSession.docType, nextDraft),
        confirmIntake: true,
      });
    }
  };

  // 피부양자 신청 시 채팅창 내 증빙 파일 업로드 처리 (Storage 20MB 지원)
  const handleChatFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file || !intakeSession) return;

    if (file.size > 20 * 1024 * 1024) {
      appendAssistantMsg({
        text: '⚠️ 증빙 파일은 **20MB 이하**의 PDF 또는 이미지 파일로 첨부해 주세요.',
        needFileUpload: true,
      });
      e.target.value = '';
      return;
    }

    const fileObj = { name: file.name, rawFile: file };
    setMessages((prev) => [
      ...prev,
      { id: `u_file_${Date.now()}`, role: 'user', text: `📎 파일 첨부: ${file.name}` },
    ]);

    const nextDraft = {
      ...intakeSession.draft,
      evidenceFile: fileObj,
    };
    const nextStep = findNextMissingStep(intakeSession.docType, nextDraft);

    if (nextStep) {
      const qText =
        typeof nextStep.question === 'function'
          ? nextStep.question(nextDraft)
          : nextStep.question;
      setIntakeSession({
        ...intakeSession,
        draft: nextDraft,
        currentStepKey: nextStep.key,
        awaitingConfirm: false,
      });
      appendAssistantMsg({
        text: `파일(${file.name})이 준비되었습니다!\n\n${qText}`,
        quickReplies: nextStep.quickReplies || null,
        canCancelIntake: true,
      });
    } else {
      setIntakeSession({
        ...intakeSession,
        draft: nextDraft,
        currentStepKey: null,
        awaitingConfirm: true,
      });
      appendAssistantMsg({
        text: buildConfirmSummary(intakeSession.docType, nextDraft),
        confirmIntake: true,
      });
    }

    e.target.value = '';
  };

// [MASTER 전용] 선택한 대기 건을 발급 처리 단계로 진입
  const startMasterIssueTarget = (reqItem) => {
    const isEmpCert = reqItem.docType === DOC_CATEGORIES[0];
    setIssueSession({
      targetReq: reqItem,
      files: [],
      step: 'UPLOAD_OR_CONFIRM',
      processing: false,
    });

    if (isEmpCert) {
      const whNote = reqItem.needWithholding
        ? `\n📌 **원천징수영수증 동시 요청:** ${reqItem.withholdingYear}년 (${reqItem.withholdingQty}부)`
        : '';
      appendAssistantMsg({
        text:
          `🗂️ **[${reqItem.branch}] ${reqItem.targetName}** 님의 **${reqItem.docType}** (${reqItem.purpose || '일반'} · ${reqItem.quantity || 1}부) 발급 처리를 진행합니다.${whNote}\n\n` +
          `아래 버튼을 눌러 발급할 **증명서 파일**을 첨부해 주세요! (다중 선택 가능)`,
        needMasterIssueFile: true,
      });
    } else {
      appendAssistantMsg({
        text:
          `🛡️ **[${reqItem.branch}] ${reqItem.targetName}** 님의 **${reqItem.docType}** (대상: ${reqItem.dependentName} · ${reqItem.dependentRelation}) 처리를 진행합니다.\n\n` +
          `확인서 파일 첨부 없이 바로 완료 처리하시거나, 전달할 코멘트를 입력해 완료하실 수 있습니다.`,
        needMasterIssueFile: true,
        canConfirmMasterIssue: true,
      });
    }
  };

  // [MASTER 전용] 채팅창에서 발급 문서 파일 선택 시 처리 (Storage 직행 · 20MB 지원)
  const handleMasterChatFileSelect = (e) => {
    const selected = Array.from(e.target.files || []);
    if (selected.length === 0 || !issueSession) return;

    const oversized = selected.find((f) => f.size > 20 * 1024 * 1024);
    if (oversized) {
      appendAssistantMsg({
        text: `⚠️ **${oversized.name}** 파일이 20MB를 초과합니다. 20MB 이하 파일을 선택해 주세요.`,
        needMasterIssueFile: true,
      });
      e.target.value = '';
      return;
    }

    const mergedFiles = [...issueSession.files, ...selected];
    setMessages((prev) => [
      ...prev,
      {
        id: `u_mfile_${Date.now()}`,
        role: 'user',
        text: `📎 발급 파일 선택: ${selected.map((f) => f.name).join(', ')}`,
      },
    ]);
    setIssueSession((prev) => (prev ? { ...prev, files: mergedFiles } : null));

    appendAssistantMsg({
      text:
        `파일 준비 완료 (${mergedFiles.length}개): **${mergedFiles.map((f) => f.name).join(', ')}**\n\n` +
        `아래 **[발급 완료 및 회신하기]** 버튼을 누르거나 코멘트를 입력하면 Storage에 업로드 후 즉시 회신됩니다!`,
      needMasterIssueFile: true,
      canConfirmMasterIssue: true,
    });

    e.target.value = '';
  };

  // [MASTER 전용] Firebase Storage에 파일 업로드 후 Firestore 완료 처리
  const completeMasterIssue = async (customComment = '') => {
    if (!issueSession?.targetReq || issueSession.processing) return;
    const { targetReq, files } = issueSession;
    const isEmpCert = targetReq.docType === DOC_CATEGORIES[0];

    if (isEmpCert && files.length === 0) {
      appendAssistantMsg({
        text: '재직증명서는 발급 파일을 최소 1개 이상 먼저 선택해 주세요!',
        needMasterIssueFile: true,
      });
      return;
    }

    setIssueSession((prev) => (prev ? { ...prev, processing: true } : null));
    setIsTyping(true);

    try {
      // 선택된 파일들을 Firebase Storage에 병렬 업로드
      const uploadedFiles = await Promise.all(
        files.map((file) =>
          uploadFileToStorage(file, `issued_docs/${targetReq.id}`)
        )
      );

      // Firestore에는 가벼운 다운로드 URL 메타데이터만 저장!
      await updateDoc(doc(db, 'hr_requests', targetReq.id), {
        status: 'COMPLETED',
        issuedFiles: uploadedFiles,
        fileName: uploadedFiles[0]?.name || null,
        fileDataUrl: uploadedFiles[0]?.url || null,
        masterComment:
          customComment.trim() ||
          (isEmpCert
            ? '검토 후 증명서 발급이 완료되었습니다.'
            : '건강보험 피부양자 등재 처리가 완료되었습니다.'),
        issuedBy: user.name,
        issuedAtClient: Date.now(),
      });

      setIssueSession(null);
      setIsTyping(false);

      appendAssistantMsg({
        text: `✅ **[${targetReq.branch}] ${targetReq.targetName}** 님의 **${targetReq.docType}** 파일 업로드 및 발급 처리가 완료되었습니다!`,
        navButtons: [
          { label: '발급 완료 내역 확인', onClick: () => onNavigate('req-history') },
        ],
      });
    } catch (err) {
      console.error('Storage 발급 업로드 오류:', err);
      setIsTyping(false);
      setIssueSession((prev) => (prev ? { ...prev, processing: false } : null));
      appendAssistantMsg({
        text: '⚠️ Storage 파일 업로드 중 오류가 발생했습니다. Firebase Storage 규칙(Rules) 권한을 확인해 주세요.',
      });
    }
  };

  // [MASTER 전용] 발급 처리 진행 중일 때 채팅 입력 응답 핸들러
  const handleMasterIssueAnswer = (answerText) => {
    const trimmed = answerText.trim();
    if (['취소', '그만', '중단', '닫기'].includes(trimmed)) {
      setIssueSession(null);
      appendAssistantMsg({ text: '진행 중이던 문서 발급 처리를 취소했습니다.' });
      return;
    }

    // 여러 대기 건 중 번호나 이름으로 대상을 고르는 단계
    if (issueSession.step === 'SELECT') {
      const pendingDocs = scopedRequests.filter((r) => r.status === 'PENDING');
      const numIdx = parseInt(trimmed.replace(/[^0-9]/g, ''), 10);
      const picked =
        (!isNaN(numIdx) && numIdx >= 1 && pendingDocs[numIdx - 1]) ||
        pendingDocs.find((r) => r.targetName && trimmed.includes(r.targetName));

      if (!picked) {
        appendAssistantMsg({
          text: '대기 목록에서 해당 번호나 성명을 찾지 못했습니다. 번호(예: 1) 또는 대상자 성명을 다시 입력해 주세요!',
        });
        return;
      }
      startMasterIssueTarget(picked);
      return;
    }

    // 파일 첨부 후 코멘트 또는 '완료' 입력 시
    const isEmpCert = issueSession.targetReq.docType === DOC_CATEGORIES[0];
    if (isEmpCert && issueSession.files.length === 0) {
      appendAssistantMsg({
        text: '먼저 아래 **[발급 문서 파일 첨부]** 버튼으로 증명서 파일을 올려주세요! (중단하려면 "취소" 입력)',
        needMasterIssueFile: true,
      });
      return;
    }

    const defaultTriggerWords = ['완료', '발급', '전송', '회신', '확인', '네', '응'];
    const commentToSave = defaultTriggerWords.includes(trimmed) ? '' : trimmed;
    completeMasterIssue(commentToSave);
  };

  // 일반 조회 / 브리핑 / 새 대화형 접수 시작 처리
  const handleGeneralQuery = (queryText) => {
    const q = queryText.trim();
    const pendingDocs = scopedRequests.filter((r) => r.status === 'PENDING');
    const rejectedDocs = scopedRequests.filter((r) => r.status === 'REJECTED');
    const unreadNotices = notices.filter(
      (n) => !Array.isArray(n.readBy) || !n.readBy.includes(myReadKey)
    );
    const thisYm = getThisYearMonth();

    // 0. [MASTER 전용] "발급 처리 해줘", "홍길동 건 발급해줘", "승인 처리해줘" -> 대기 문서 발급 모드 실행!
    const isExplicitNewIntake =
      q.includes('새로') || q.includes('신규') || q.includes('대리 접수') || q.includes('새 접수');

    if (
      isMaster &&
      !isExplicitNewIntake &&
      !q.includes('?') &&
      !q.includes('어떤') &&
      !q.includes('현황') &&
      !q.includes('내역') &&
      (q.includes('처리') ||
        (q.includes('발급') && (q.includes('해줘') || q.includes('해주세요') || q.includes('해 줘') || q.includes('진행') || q.includes('할래'))))
    ) {
      if (pendingDocs.length === 0) {
        appendAssistantMsg({
          text: '현재 처리 대기 중인 문서 접수 건이 없습니다!',
        });
        return;
      }

      // 특정 임직원 이름이 함께 언급되었으면 바로 해당 건 선택
      const namedTarget = pendingDocs.find((r) => r.targetName && q.includes(r.targetName));
      if (namedTarget) {
        startMasterIssueTarget(namedTarget);
        return;
      }

      // 대기 건이 딱 1건이면 묻지 않고 바로 해당 건 처리 시작
      if (pendingDocs.length === 1) {
        startMasterIssueTarget(pendingDocs[0]);
        return;
      }

      // 대기 건이 2건 이상이면 선택지 버튼 제시
      setIssueSession({
        targetReq: null,
        files: [],
        step: 'SELECT',
        processing: false,
      });
      const listText = pendingDocs
        .slice(0, 6)
        .map((r, i) => `${i + 1}. **[${r.branch}] ${r.targetName}** — ${r.docType}`)
        .join('\n');

      appendAssistantMsg({
        text: `현재 대기 중인 문서가 **${pendingDocs.length}건** 있습니다. 어느 건을 발급 처리할까요?\n\n${listText}`,
        quickReplies: pendingDocs.slice(0, 5).map((r, i) => `${i + 1}번 ${r.targetName}`),
      });
      return;
    }

    // 1. 서류 신규 접수·신청 요청 감지 (단, MASTER는 '새로/신규 접수'라고 명시했을 때만 신규 접수 진입!)
    const isOtherMenuTopic =
      q.includes('근태') || q.includes('연차') || q.includes('공지') || q.includes('가입') || q.includes('설문');

    // 질문/확인 의도 판별 ("어떤", "무슨", "뭐", "누구", "몇", "발급건", "신청건", "?" 등)
    const isQuestionOrLookup =
      q.includes('?') ||
      q.includes('어떤') ||
      q.includes('무슨') ||
      q.includes('뭐') ||
      q.includes('누구') ||
      q.includes('어느') ||
      q.includes('몇') ||
      q.includes('알려') ||
      q.includes('보여') ||
      q.includes('확인') ||
      q.includes('현황') ||
      q.includes('내역') ||
      q.includes('조회') ||
      q.includes('찾아') ||
      q.includes('목록') ||
      q.includes('리스트') ||
      q.includes('발급건') ||
      q.includes('신청건') ||
      q.includes('접수건') ||
      q.includes('대기건') ||
      q.endsWith('야') ||
      q.endsWith('가요') ||
      q.endsWith('나요') ||
      q.endsWith('어');

    // 명확한 실행 명령 의도 ("해줘", "할래", "할게", "부탁", "시작", "새로" 등)
    const hasExplicitCommand =
      q.includes('해줘') ||
      q.includes('해주세요') ||
      q.includes('해 줘') ||
      q.includes('할래') ||
      q.includes('할게') ||
      q.includes('부탁') ||
      q.includes('새로') ||
      q.includes('신규') ||
      q.includes('작성') ||
      q.includes('시작');

    const hasDocTopic =
      q.includes('재직') ||
      q.includes('피부양자') ||
      q.includes('원천징수') ||
      q.includes('증명서') ||
      q.includes('서류') ||
      q.includes('문서');

    const hasIntakeWord =
      q.includes('접수') || q.includes('신청') || q.includes('발급') || q.includes('등재');

    // 질문형이 아니면서 + 문서/접수 키워드와 실행 의도가 함께 있을 때만 대화형 접수 시작!
   if (
      (!isMaster || isExplicitNewIntake) &&
      !isOtherMenuTopic &&
      !isQuestionOrLookup &&
      ((hasDocTopic && (hasIntakeWord || hasExplicitCommand)) ||
        (hasIntakeWord && hasExplicitCommand))
    ) {
      const { docType, draft: rawDraft } = extractInitialDraft(q);
      const draft = { ...rawDraft, isMasterIntake: isMaster };
      const firstStep = findNextMissingStep(docType, draft);

      const recognizedItems = [
        draft.targetName ? `성명(${draft.targetName})` : null,
        draft.position ? `직위(${draft.position})` : null,
        draft.purpose ? `용도(${draft.purpose})` : null,
        draft.quantity ? `수량(${draft.quantity}부)` : null,
      ].filter(Boolean);

      const prefix =
        recognizedItems.length > 0
          ? `네! **[${docType}]** 접수를 시작할게요.\n말씀해주신 **${recognizedItems.join(', ')}** 정보는 먼저 기록해 두었습니다.\n\n`
          : `네! **[${docType}]** 대화형 접수를 시작할게요. 필요한 항목만 차례대로 여쭤보겠습니다.\n\n`;

      if (firstStep) {
        const qText =
          typeof firstStep.question === 'function'
            ? firstStep.question(draft)
            : firstStep.question;

        setIntakeSession({
          docType,
          draft,
          currentStepKey: firstStep.key,
          awaitingConfirm: false,
          submitting: false,
        });

        appendAssistantMsg({
          text: `${prefix}${qText}`,
          quickReplies: firstStep.quickReplies || null,
          needFileUpload: firstStep.type === 'file',
          canCancelIntake: true,
        });
      }
      return;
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

        appendAssistantMsg({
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
            { label: '근태 접수 · 확인 이동', onClick: () => onNavigate('att-upload') },
          ],
        });
      } else {
        const revisionAtt = scopedAttendance.filter((r) => r.status === 'REVISION');
        const thisMonthDone = scopedAttendance.some((r) => r.targetMonth === thisYm);

        appendAssistantMsg({
          text:
            `📅 ${user.branch} 근태·연차 보고 상태입니다.\n\n` +
            `• 이번 달(${thisYm}) 제출 여부: ${
              thisMonthDone ? '제출 완료' : '아직 제출 전입니다'
            }\n` +
            `• 본사 보완 요청 건: ${revisionAtt.length}건`,
          navButtons: [
            { label: '근태 등록하기 이동', onClick: () => onNavigate('att-upload') },
          ],
        });
      }
      return;
    }

    // 3. [공통] 공지사항 문의
    if (q.includes('공지')) {
      const latest = notices[0];
      appendAssistantMsg({
        text:
          unreadNotices.length > 0
            ? `📢 현재 읽지 않은 새 공지사항이 ${unreadNotices.length}건 있습니다.\n최근 공지: "${unreadNotices[0].title}"`
            : latest
            ? `모든 공지사항을 확인하셨습니다! 최근 공지: "${latest.title}"`
            : '현재 등록된 공지사항이 없습니다.',
        navButtons: [
          { label: '공지사항 보러가기', onClick: () => onNavigate('notices') },
        ],
      });
      return;
    }

    // 3-2. "어떤 문서 발급건이야?", "문서 대기 목록 알려줘" 등 문서 건별 상세 질문 응답
    if (
      isQuestionOrLookup &&
      (hasDocTopic || q.includes('발급') || q.includes('신청') || q.includes('접수'))
    ) {
      if (pendingDocs.length === 0) {
        appendAssistantMsg({
          text: isMaster
            ? '현재 본사에 대기 중인 문서 발급 요청 건이 없습니다.'
            : `현재 ${user.branch}에서 발급 대기 중인 문서 신청 건이 없습니다.`,
          navButtons: [
            { label: '발급 완료 내역 보기', onClick: () => onNavigate('req-history') },
          ],
        });
        return;
      }

      const detailLines = pendingDocs.slice(0, 5).map((r, idx) => {
        const extra =
          r.docType === DOC_CATEGORIES[0]
            ? `${r.purpose || '용도 미기재'} · ${r.quantity || 1}부${
                r.needWithholding ? ' (+원천징수)' : ''
              }`
            : `피부양자: ${r.dependentName || '-'} (${r.dependentRelation || '-'})`;
        return `${idx + 1}. **[${r.branch}] ${r.targetName}** (${r.position || r.department || '임직원'})\n   └ ${r.docType} (${extra})`;
      });

      const moreText =
        pendingDocs.length > 5 ? `\n\n외 ${pendingDocs.length - 5}건이 더 있습니다.` : '';

      appendAssistantMsg({
        text: `📄 현재 처리 대기 중인 문서 **총 ${pendingDocs.length}건**의 상세 내역입니다.\n\n${detailLines.join(
          '\n\n'
        )}${moreText}`,
        navButtons: [
          {
            label: isMaster ? '문서 발급 처리하러 가기' : '신청 현황 보드로 이동',
            onClick: () => onNavigate('req-active'),
          },
        ],
      });
      return;
    }

    // 4. [공통] 브리핑 / 대기 / 현황 요약
    if (q.includes('브리핑') || q.includes('대기') || q.includes('현황') || q.includes('요약')) {
      if (isMaster) {
        const pendingAttCount = scopedAttendance.filter((r) => r.status === 'PENDING').length;
        appendAssistantMsg({
          text:
            `📋 현재 본사 HR 통합 대기 브리핑입니다.\n\n` +
            `• 문서 발급 대기: ${pendingDocs.length}건\n` +
            `• 월별 근태 확인 대기: ${pendingAttCount}건\n` +
            `• 신규 회원 승인 대기: ${pendingUserCount}건\n\n` +
            (pendingDocs.length > 0
              ? `최근 접수 문서: [${pendingDocs[0].branch}] ${pendingDocs[0].targetName} (${pendingDocs[0].docType})`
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
        });
      } else {
        const revisionAttCount = scopedAttendance.filter((r) => r.status === 'REVISION').length;
        appendAssistantMsg({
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
        });
      }
      return;
    }

    // 5. 임직원 이름 이력 검색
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
      appendAssistantMsg({
        text: `🔍 '${top.targetName}' 임직원 신청 내역 ${matchedReqs.length}건을 찾았습니다.\n최근 건: [${top.branch}] ${top.docType} (${statusKo})`,
        navButtons: [
          {
            label: top.status === 'COMPLETED' ? '발급 내역 이동' : '접수 목록 이동',
            onClick: () =>
              onNavigate(top.status === 'COMPLETED' ? 'req-history' : 'req-active'),
          },
        ],
      });
      return;
    }

    // 6. 기본 가이드
    appendAssistantMsg({
      text: isMaster
        ? `제가 도와드릴 수 있는 명령어입니다!\n• "오늘 대기 건 브리핑해줘"\n• "이번 달 근태 미제출 지사 알려줘"\n• 임직원 성명 입력 시 신청 이력 조회`
        : `아래처럼 편하게 말씀해 보세요!\n• "홍길동 님의 재직증명서 발급해줘"\n• "건강보험 피부양자 등재 신청해줘"\n• "현재 진행 현황 요약해줘"`,
    });
  };

// Gemini 전달용 안전 컨텍스트 생성 (주민등록번호·파일 URL 등 민감 필드 원천 제외!)
  const buildSafeContext = () => {
    const thisYm = getThisYearMonth();
    const submittedBranches = Array.from(
      new Set(
        scopedAttendance
          .filter((r) => r.targetMonth === thisYm)
          .map((r) => r.branch)
      )
    );
    const missingBranches = BRANCH_LIST.filter(
      (b) => !submittedBranches.includes(b)
    );

    return {
      currentUser: {
        name: user.name,
        role: user.role,
        branch: user.branch,
      },
      thisYearMonth: thisYm,
      pendingUserApprovalCount: isMaster ? pendingUserCount : undefined,
      attendanceSummary: {
        pendingOrRevisionCount: scopedAttendance.filter((r) =>
          isMaster ? r.status === 'PENDING' : r.status === 'REVISION'
        ).length,
        submittedBranchesThisMonth: isMaster ? submittedBranches : undefined,
        missingBranchesThisMonth: isMaster ? missingBranches : undefined,
        myBranchSubmittedThisMonth: !isMaster
          ? scopedAttendance.some((r) => r.targetMonth === thisYm)
          : undefined,
      },
      recentRequests: scopedRequests.slice(0, 20).map((r) => ({
        branch: r.branch,
        docType: r.docType,
        targetName: r.targetName,
        department: r.department || '',
        position: r.position || '',
        purpose: r.purpose || '',
        quantity: r.quantity || 1,
        needWithholding: Boolean(r.needWithholding),
        desiredDate: r.desiredDate || '',
        status: r.status,
        masterComment: r.masterComment || '',
      })),
      recentNotices: notices.slice(0, 8).map((n) => ({
        title: n.title,
        content: (n.content || '').slice(0, 400),
        isPinned: Boolean(n.isPinned),
        isUnread: !Array.isArray(n.readBy) || !n.readBy.includes(myReadKey),
        scheduleRange:
          n.isSchedule && n.scheduleStart
            ? `${n.scheduleStart} ~ ${n.scheduleEnd}`
            : null,
      })),
      surveySummary: isMaster
        ? surveys.slice(0, 8).map((sv) => {
            const matchedRes = surveyResponses.filter((r) => r.surveyId === sv.id);
            const flatAtts = matchedRes.flatMap((res) => {
              const rep =
                res.attendees?.[0]?.name?.trim() || res.repName?.trim() || '응답자';
              return (res.attendees || []).map((att, idx) => ({
                name: (att.name || '').trim() || rep,
                relation: idx === 0 ? '본인' : (att.relation || '').trim() || '동반인',
                repName: rep,
                answers: att.answers || {},
                seat: res.seatMap?.[att.id] || '',
                memo: idx === 0 ? (res.commonMemo || '').trim() : '',
              }));
            });

            // 객관식 문항별 실시간 집계 & 주관식 답변 추출
            const questionStats = (sv.questions || []).map((q) => {
              if (q.type === 'TEXT') {
                const textAnswers = flatAtts
                  .map((a) =>
                    a.answers[q.id] ? `${a.name}: ${a.answers[q.id]}` : null
                  )
                  .filter(Boolean)
                  .slice(0, 25);
                return { question: q.title, type: 'TEXT', textAnswers };
              }
              const optionCounts = {};
              (q.options || []).forEach((opt) => {
                optionCounts[opt] = 0;
              });
              flatAtts.forEach((a) => {
                const ans = a.answers[q.id];
                if (Array.isArray(ans)) {
                  ans.forEach((v) => {
                    optionCounts[v] = (optionCounts[v] || 0) + 1;
                  });
                } else if (ans) {
                  optionCounts[ans] = (optionCounts[ans] || 0) + 1;
                }
              });
              return { question: q.title, type: q.type, optionCounts };
            });

            return {
              title: sv.title,
              status: sv.status === 'CLOSED' ? '마감됨' : '진행중',
              allowCompanions: Boolean(sv.allowCompanions),
              responseTeamCount: matchedRes.length,
              totalAttendeeCount: flatAtts.length,
              unassignedSeatCount: flatAtts.filter((a) => !a.seat).length,
              questionStats,
              attendeesPreview: flatAtts.slice(0, 30).map((a) => ({
                name: a.relation === '본인' ? a.name : `${a.name}(${a.repName} ${a.relation})`,
                seat: a.seat || '미배정',
                memo: a.memo || undefined,
              })),
            };
          })
        : undefined,
    };
  };

  // Gemini 구조화 응답을 기존 접수/발급 세션 및 채팅 UI로 연결
  const askGeminiAssistant = async (trimmed) => {
    try {
      const res = await fetch('/api/ramos-ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          history: messages.slice(-6).map((m) => ({
            role: m.role,
            text: m.text,
          })),
          context: buildSafeContext(),
        }),
      });

      if (!res.ok) throw new Error('API failed');
      const ai = await res.json();

      // 1) [MASTER 전용] 대기 문서 즉시 발급 처리 세션 연결
      if (ai.intent === 'START_MASTER_ISSUE' && isMaster) {
        const pendingDocs = scopedRequests.filter((r) => r.status === 'PENDING');
        const requestedName = (ai.targetRequestName || ai.draft?.targetName || '').trim();

        // 특정 이름을 지정했는데 대기 목록에 없는 경우 -> 엉뚱한 사람 건을 열지 않고 신규 대리 접수로 자동 전환!
        if (requestedName) {
          const named = pendingDocs.find(
            (r) => r.targetName && r.targetName.includes(requestedName)
          );
          if (named) {
            startMasterIssueTarget(named);
            return;
          }
          // 대기 목록에 없는 이름이면 아래 2) START_INTAKE(신규 접수) 로직으로 자연스럽게 넘김
          ai.intent = 'START_INTAKE';
          ai.draft = { ...(ai.draft || {}), targetName: requestedName };
          ai.reply = `현재 대기 목록에 **${requestedName}** 님의 신청 건이 없어 **신규 대리 접수**로 바로 도와드릴게요!`;
        } else {
          if (pendingDocs.length === 0) {
            appendAssistantMsg({ text: '현재 처리 대기 중인 문서 접수 건이 없습니다!' });
            return;
          }
          if (pendingDocs.length === 1) {
            startMasterIssueTarget(pendingDocs[0]);
            return;
          }
          setIssueSession({
            targetReq: null,
            files: [],
            step: 'SELECT',
            processing: false,
          });
          const listText = pendingDocs
            .slice(0, 6)
            .map((r, i) => `${i + 1}. **[${r.branch}] ${r.targetName}** — ${r.docType}`)
            .join('\n');
          appendAssistantMsg({
            text: `현재 대기 중인 문서가 **${pendingDocs.length}건** 있습니다. 어느 건을 발급 처리할까요?\n\n${listText}`,
            quickReplies: pendingDocs.slice(0, 5).map((r, i) => `${i + 1}번 ${r.targetName}`),
          });
          return;
        }
      }

      // 2) 원샷 서류 접수 추출 -> 기존 대화형 접수 엔진(intakeSession)과 자동 결합!
      if (ai.intent === 'START_INTAKE') {
        const targetDocType =
          ai.docType === DOC_CATEGORIES[1] ? DOC_CATEGORIES[1] : DOC_CATEGORIES[0];

        const cleanedDraft = { isMasterIntake: isMaster };
        if (ai.draft && typeof ai.draft === 'object') {
          Object.entries(ai.draft).forEach(([k, v]) => {
            if (v !== null && v !== undefined && v !== '') {
              if (k === 'joinDate' || k === 'birthDate' || k === 'desiredDate') {
                const norm = normalizeDateInput(String(v));
                if (norm) cleanedDraft[k] = norm;
              } else {
                cleanedDraft[k] = v;
              }
            }
          });
        }

        const nextStep = findNextMissingStep(targetDocType, cleanedDraft);

        if (!nextStep) {
          // 모든 필수 항목이 한 문장에 다 들어온 경우 -> 중간 질문 없이 바로 최종 접수 확인!
          setIntakeSession({
            docType: targetDocType,
            draft: cleanedDraft,
            currentStepKey: null,
            awaitingConfirm: true,
            submitting: false,
          });
          appendAssistantMsg({
            text: buildConfirmSummary(targetDocType, cleanedDraft),
            confirmIntake: true,
          });
          return;
        }

        const qText =
          typeof nextStep.question === 'function'
            ? nextStep.question(cleanedDraft)
            : nextStep.question;

        setIntakeSession({
          docType: targetDocType,
          draft: cleanedDraft,
          currentStepKey: nextStep.key,
          awaitingConfirm: false,
          submitting: false,
        });

        appendAssistantMsg({
          text: `${ai.reply ? `${ai.reply}\n\n` : ''}${qText}`,
          quickReplies: nextStep.quickReplies || null,
          needFileUpload: nextStep.type === 'file',
          canCancelIntake: true,
        });
        return;
      }

      // 3) 일반 대화 / 브리핑 / 날씨 / 초안 작성 응답
      const validMenus = [
        'dashboard', 'scheduler', 'notices', 'req-active', 'req-history',
        'att-upload', 'att-history', 'surveys', 'user-approval', 'user-list',
      ];
      const navButtons =
        ai.navTarget && validMenus.includes(ai.navTarget)
          ? [
              {
                label: ai.navLabel || '해당 메뉴로 이동',
                onClick: () => onNavigate(ai.navTarget),
              },
            ]
          : undefined;

      appendAssistantMsg({
        text: ai.reply || '요청하신 내용을 확인했습니다.',
        navButtons,
      });
    } catch (err) {
      // 로컬 개발 환경(npm run dev)이거나 API 일시 오류 시 기존 규칙형 엔진으로 안전하게 자동 전환!
      console.warn('Gemini 연결 폴백 (기존 로컬 엔진 사용):', err);
      handleGeneralQuery(trimmed);
    } finally {
      setIsTyping(false);
    }
  };

    const triggerPrompt = (promptText) => {
    const trimmed = promptText.trim();
    if (!trimmed || isTyping) return;

    setMessages((prev) => [
      ...prev,
      { id: `u_${Date.now()}`, role: 'user', text: trimmed },
    ]);
    setInput('');
    setIsTyping(true);

    // 이미 진행 중인 접수/발급 스텝 답변은 딜레이 없이 즉시 로컬 엔진으로 처리!
    if (issueSession || intakeSession) {
      setTimeout(() => {
        setIsTyping(false);
        if (issueSession) {
          handleMasterIssueAnswer(trimmed);
        } else {
          handleIntakeStepAnswer(trimmed);
        }
      }, 220);
      return;
    }

    // 자유 질문 및 첫 요청은 Gemini API 호출
    askGeminiAssistant(trimmed);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    triggerPrompt(input);
  };

  // **굵은 텍스트** 간단 렌더링 헬퍼
  const renderFormattedText = (raw) => {
    if (!raw) return null;
    const parts = raw.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={i} className="text-white font-extrabold">
            {part.slice(2, -2)}
          </strong>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  const quickChips = isMaster
    ? [
        { label: '대기 브리핑', icon: ClipboardList, prompt: '오늘 대기 건 브리핑해줘' },
        { label: '미제출 지사', icon: CalendarCheck2, prompt: '이번 달 근태 미제출 지사 알려줘' },
        { label: '공지 현황', icon: Megaphone, prompt: '공지사항 현황 알려줘' },
      ]
    : [
        { label: '재직증명 접수', icon: FilePlus2, prompt: '재직증명서 발급 신청해줘' },
        { label: '피부양자 접수', icon: FilePlus2, prompt: '건강보험 피부양자 등재 신청해줘' },
        { label: '진행 현황', icon: ClipboardList, prompt: '현재 진행 현황 요약해줘' },
      ];

  return (
    <div className="bg-[#0B1E3B] text-white rounded-2xl p-4 sm:p-5 shadow-lg border border-blue-900/50 flex flex-col h-full overflow-hidden">
      {/* 숨겨진 증빙/발급 파일 업로더 (문서 + 이미지 통합 지원) */}
      <input
        ref={chatFileInputRef}
        type="file"
        accept={AI_FILE_ACCEPT}
        onChange={handleChatFileSelect}
        className="hidden"
      />
      <input
        ref={masterIssueFileRef}
        type="file"
        accept={AI_FILE_ACCEPT}
        multiple
        onChange={handleMasterChatFileSelect}
        className="hidden"
      />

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
              {intakeSession
                ? `📝 ${intakeSession.docType} 대화형 접수 진행 중`
                : isMaster
                ? '실시간 대기 건 브리핑 · 미제출 지사 추적'
                : '모달 없이 대화만으로 서류 작성 · 접수 완료'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setIntakeSession(null);
            setMessages([getWelcomeMessage()]);
          }}
          title="대화 초기화"
          className="p-1.5 rounded-lg text-blue-300/70 hover:text-white hover:bg-white/10 transition cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* 상단 상태 바: 접수 진행 중일 때는 진행 배너 & 중단 버튼 표시, 평소에는 퀵 칩 표시 */}
      {intakeSession ? (
        <div className="py-2 px-3 my-2 rounded-xl bg-blue-600/25 border border-blue-400/30 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] font-extrabold text-blue-200 truncate">
            진행 중: {intakeSession.docType}
            {intakeSession.draft.targetName ? ` (${intakeSession.draft.targetName})` : ''}
          </span>
          <button
            type="button"
            onClick={() => triggerPrompt('취소')}
            className="text-[10px] font-extrabold px-2 py-0.5 rounded-md bg-white/10 hover:bg-rose-500 text-blue-100 hover:text-white transition cursor-pointer shrink-0"
          >
            접수 취소
          </button>
        </div>
      ) : (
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
      )}

      {/* 대화 메시지 스트림 */}
      <div className="custom-scrollbar flex-1 py-3 pr-1 space-y-3 overflow-y-auto text-xs">
        {messages.map((msg, idx) => {
          const isUser = msg.role === 'user';
          const isLastMsg = idx === messages.length - 1;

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
                className={`max-w-[92%] min-w-0 rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${
                  isUser
                    ? 'bg-blue-600 text-white font-semibold rounded-br-sm'
                    : 'bg-white/10 border border-white/10 text-blue-100 rounded-bl-sm'
                }`}
              >
                {renderFormattedText(msg.text)}

                {/* 초기 추천 액션 버튼 */}
                {msg.actions?.length > 0 && !intakeSession && (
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

                {/* 질문 단계용 빠른 선택지 버튼 (마지막 메시지일 때만 활성) */}
                {isLastMsg && (intakeSession || issueSession) && msg.quickReplies?.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {msg.quickReplies.map((qr, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => triggerPrompt(qr)}
                        className="px-2.5 py-1 rounded-lg bg-blue-500/30 hover:bg-blue-500 border border-blue-400/40 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        {qr}
                      </button>
                    ))}
                  </div>
                )}

                {/* 피부양자 증빙 파일 업로드 버튼 */}
                {isLastMsg && intakeSession && msg.needFileUpload && (
                  <div className="mt-2.5">
                    <button
                      type="button"
                      onClick={() => chatFileInputRef.current?.click()}
                      className="w-full py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                    >
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>가족관계증명서(상세) 파일 선택하기</span>
                    </button>
                  </div>
                )}

                {/* 최종 접수 확인/취소 버튼 */}
                {isLastMsg && intakeSession?.awaitingConfirm && msg.confirmIntake && (
                  <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center gap-2">
                    <button
                      type="button"
                      disabled={intakeSession.submitting}
                      onClick={() => submitIntakeToFirestore(intakeSession)}
                      className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 shadow-sm transition cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{intakeSession.submitting ? '접수 중...' : '네, 바로 접수할게요'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={intakeSession.submitting}
                      onClick={() => triggerPrompt('취소')}
                      className="py-2 px-3 rounded-xl bg-white/10 hover:bg-rose-500/80 text-white text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>취소</span>
                    </button>
                  </div>
                )}

                {/* [MASTER 전용] 채팅창 내 증명서 파일 첨부 및 발급 완료 버튼 */}
                {isLastMsg && issueSession?.step === 'UPLOAD_OR_CONFIRM' && (msg.needMasterIssueFile || msg.canConfirmMasterIssue) && (
                  <div className="mt-3 pt-2.5 border-t border-white/15 space-y-2">
                    {msg.needMasterIssueFile && (
                      <button
                        type="button"
                        disabled={issueSession.processing}
                        onClick={() => masterIssueFileRef.current?.click()}
                        className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                      >
                        <Paperclip className="w-3.5 h-3.5" />
                        <span>
                          {issueSession.files.length > 0
                            ? `발급 파일 추가 첨부 (현재 ${issueSession.files.length}개)`
                            : '발급 문서 파일 첨부하기'}
                        </span>
                      </button>
                    )}

                    {msg.canConfirmMasterIssue && (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={issueSession.processing}
                          onClick={() => completeMasterIssue('')}
                          className="flex-1 py-2 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center justify-center gap-1 shadow-sm transition cursor-pointer disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {issueSession.processing ? '처리 중...' : '발급 완료 및 회신하기'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={issueSession.processing}
                          onClick={() => triggerPrompt('취소')}
                          className="py-2 px-3 rounded-xl bg-white/10 hover:bg-rose-500/80 text-white text-xs font-bold transition cursor-pointer"
                        >
                          취소
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* 일반 화면 이동 버튼 */}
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
            <span>
              {intakeSession || issueSession
                ? '작성 내용 확인 중...'
                : 'Ramos AI가 답변을 정리하고 있습니다...'}
            </span>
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
            intakeSession
              ? '답변을 입력해 주세요 ("취소" 입력 시 중단)...'
              : isMaster
              ? '브리핑 요청 또는 임직원 이름 검색...'
              : '예: 홍길동 님의 재직증명서 발급해줘'
          }
          className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 focus:border-blue-400 focus:bg-white/15 focus:outline-none text-xs text-white placeholder-blue-200/45 font-medium transition"        />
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
