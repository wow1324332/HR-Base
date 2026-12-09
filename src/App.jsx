import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { Sparkles, X, Menu } from 'lucide-react';
import { db } from './firebaseConfig';
import LoginModal from './components/LoginModal';
import LoadingTransition from './components/LoadingTransition';
import Sidebar from './components/Sidebar';
import DashboardHome from './components/DashboardHome';
import NoticeBoard from './components/NoticeBoard';
import RequestBoard from './components/RequestBoard';
import AttendanceBoard from './components/AttendanceBoard';
import UserApprovalBoard from './components/UserApprovalBoard';
import MemberManageBoard from './components/MemberManageBoard';
import FloatingMessenger from './components/FloatingMessenger';
import RamosAiPanel from './components/RamosAiPanel';
import SurveyBoard from './components/SurveyBoard';
import PublicSurveyForm from './components/PublicSurveyForm';
import ScheduleBoard from './components/ScheduleBoard';
import { COMPANY_INFO, ROLES } from './constants';

export default function App() {
  const [user, setUser] = useState(null);
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);
  const [activeMenu, setActiveMenu] = useState('dashboard'); // 'dashboard' | 'requests' | 'users'
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isBoardScrolled, setIsBoardScrolled] = useState(false);
  const [isAiFloatingOpen, setIsAiFloatingOpen] = useState(false);
  const [enableAiAnim, setEnableAiAnim] = useState(false);

  useEffect(() => {
    setIsBoardScrolled(false);
    setEnableAiAnim(false);
    setIsAiFloatingOpen(false);
    setIsMobileMenuOpen(false);
  }, [activeMenu]);

  // Firestore 실시간 신청 목록 및 지사 계정 상태
  const [requests, setRequests] = useState([]);
  const [memberUsers, setMemberUsers] = useState([]);
  const [notices, setNotices] = useState([]);
  const [attendanceReports, setAttendanceReports] = useState([]);
  const [surveys, setSurveys] = useState([]);
  const [surveyResponses, setSurveyResponses] = useState([]);
  const [schedules, setSchedules] = useState([]);

  // 외부 설문 링크(?surveyId=xxx) 접속 여부 감지
  const publicSurveyId = new URLSearchParams(window.location.search).get('surveyId');

  // 향후 AI 봇이 신청 모달을 자동으로 띄울 때 사용할 상태
  const [externalFormModal, setExternalFormModal] = useState({
    isOpen: false,
    prefill: null,
  });

  // 저장된 로그인 세션 복원
  useEffect(() => {
    const saved = localStorage.getItem('ramos_hr_user');
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch {
        localStorage.removeItem('ramos_hr_user');
      }
    }
  }, []);

  // Firestore 실시간 구독
  useEffect(() => {
    const q = query(
      collection(db, 'hr_requests'),
      orderBy('createdAtClient', 'desc')
    );
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        }));
        setRequests(list);
      },
      (err) => {
        console.error('Firestore 실시간 구독 오류:', err);
      }
    );
  return () => unsubscribe();
  }, [user]);

  // 공지사항 실시간 전역 구독
  useEffect(() => {
    if (!user) {
      setNotices([]);
      return;
    }

    const unsubscribe = onSnapshot(collection(db, 'hr_notices'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => {
          if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
            return a.isPinned ? -1 : 1;
          }
          return (b.createdAtClient || 0) - (a.createdAtClient || 0);
        });
    setNotices(list);
    });

    return () => unsubscribe();
  }, [user]);

  // 월별 근태 · 연차 보고서 실시간 구독
  useEffect(() => {
    if (!user) {
      setAttendanceReports([]);
      return;
    }

    const q = query(
      collection(db, 'hr_attendance_reports'),
      orderBy('createdAtClient', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snap) => {
      setAttendanceReports(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    return () => unsubscribe();
  }, [user]);

  // 설문조사 목록 및 전체 응답 실시간 구독 (MASTER 전용)
  useEffect(() => {
    if (!user || user.role !== ROLES.MASTER) {
      setSurveys([]);
      setSurveyResponses([]);
      return;
    }
    const qSurveys = query(
      collection(db, 'hr_surveys'),
      orderBy('createdAtClient', 'desc')
    );
    const unsubSurveys = onSnapshot(qSurveys, (snap) => {
      setSurveys(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });

    const unsubResponses = onSnapshot(
      collection(db, 'hr_survey_responses'),
      (snap) => {
        setSurveyResponses(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    );

    return () => {
      unsubSurveys();
      unsubResponses();
    };
  }, [user]);

  // 통합 스케줄러 직접 등록 일정(hr_schedules) 실시간 구독
  useEffect(() => {
    if (!user) {
      setSchedules([]);
      return;
    }
    const q = query(
      collection(db, 'hr_schedules'),
      orderBy('createdAtClient', 'desc')
    );
    const unsubscribe = onSnapshot(q, (snap) => {
      setSchedules(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsubscribe();
  }, [user]);

  // Firestore 지사 계정(hr_users) 실시간 구독
  useEffect(() => {
    const unsubscribeUsers = onSnapshot(
      collection(db, 'hr_users'),
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => {
            const timeA = a.createdAt?.toMillis ? a.createdAt.toMillis() : 0;
            const timeB = b.createdAt?.toMillis ? b.createdAt.toMillis() : 0;
            return timeB - timeA;
          });
        setMemberUsers(list);
      },
      (err) => {
        console.error('계정 목록 구독 오류:', err);
      }
    );
    return () => unsubscribeUsers();
  }, []);

  const handleLoginSuccess = (loggedInUser, remember) => {
    setUser(loggedInUser);
    setIsLoadingBoard(true);
    if (remember) {
      localStorage.setItem('ramos_hr_user', JSON.stringify(loggedInUser));
    } else {
      localStorage.removeItem('ramos_hr_user');
    }
  };

  const handleQuickSwitch = (targetUser) => {
    setUser(targetUser);
    localStorage.setItem('ramos_hr_user', JSON.stringify(targetUser));
  };

  const handleLogout = () => {
    setUser(null);
    setIsLoadingBoard(false);
    localStorage.removeItem('ramos_hr_user');
  };

  // 외부 설문 공유 링크(?surveyId=...)로 접속한 경우 로그인 없이 심플 설문 폼 단독 표시!
  if (publicSurveyId) {
    return <PublicSurveyForm surveyId={publicSurveyId} />;
  }

  if (!user) {
    return <LoginModal onLoginSuccess={handleLoginSuccess} />;
  }

  if (isLoadingBoard) {
    return (
      <LoadingTransition
        user={user}
        onComplete={() => setIsLoadingBoard(false)}
      />
    );
  }

  const isMaster = user.role === ROLES.MASTER;

  // 권한에 맞는 실시간 통계 계산
  const scopedRequests = isMaster
    ? requests
    : requests.filter((r) => r.branch === user.branch);
  const pendingCount = scopedRequests.filter((r) => r.status === 'PENDING').length;
  const completedCount = scopedRequests.filter((r) => r.status === 'COMPLETED').length;
  const pendingUserCount = memberUsers.filter((u) => u.status === 'PENDING').length;

  // 내가 아직 읽지 않은 공지사항 개수 계산
  const myReadKey = isMaster ? 'MASTER' : user.empNo || user.uid;
  const unreadNoticeCount = notices.filter(
    (n) => !Array.isArray(n.readBy) || !n.readBy.includes(myReadKey)
  ).length;

  // 권한별 미확인 근태 보고서 개수 (MASTER: 확인대기 건수, MEMBER: 보완요청 건수)
  const scopedAttendance = isMaster
    ? attendanceReports
    : attendanceReports.filter((r) => r.branch === user.branch);
  const pendingAttendanceCount = scopedAttendance.filter((r) =>
    isMaster ? r.status === 'PENDING' : r.status === 'REVISION'
  ).length;

  const docGroupTitle = isMaster ? '문서 접수 · 발급' : '문서 신청 · 수령';
  const menuTitleMap = {
    dashboard: '대시보드',
    scheduler: '스케쥴러',
    notices: '공지사항',
    'req-active': `${docGroupTitle} / ${isMaster ? '문서 접수 및 발급' : '문서 신청 및 진행'}`,
    'req-history': `${docGroupTitle} / 발급 내역`,
    'att-upload': `근태 관리 / ${isMaster ? '근태 보고 접수 · 확인' : '근태 등록하기'}`,
    'att-history': '근태 관리 / 보고 완료 내역',
    surveys: '설문조사',
    'user-approval': '회원 관리 / 가입 승인 관리',
    'user-list': '회원 관리 / 가입 회원 정보',
  };

  const totalMobileBadge =
    unreadNoticeCount +
    pendingCount +
    pendingAttendanceCount +
    (isMaster ? pendingUserCount : 0);

  return (
    <div
      className="h-[100dvh] overflow-hidden bg-[#E8F0FE] bg-cover bg-no-repeat bg-fixed text-slate-900 flex"
      style={{
        backgroundImage: "url('/app-bg.webp')",
        backgroundPosition: 'right bottom',
      }}
    >
      {/* 좌측 폴딩 사이드바 (모바일에서는 슬라이드 드로어로 동작) */}
      <Sidebar
        user={user}
        activeMenu={activeMenu}
        setActiveMenu={setActiveMenu}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        isMobileOpen={isMobileMenuOpen}
        setIsMobileOpen={setIsMobileMenuOpen}
        pendingCount={pendingCount}
        pendingUserCount={pendingUserCount}
        unreadNoticeCount={unreadNoticeCount}
        pendingAttendanceCount={pendingAttendanceCount}
        onLogout={handleLogout}
      />

      {/* 우측 메인 컨텐츠 컬럼 (PC에서만 lg:-ml-5로 사이드바 라운딩 뒤쪽을 채움) */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden lg:-ml-5">
        {/* 상단 슬림 페이지 헤더 (모바일 14~16 높이 컴팩트화 + 좌측 햄버거 버튼) */}
        <header
          className={`h-14 sm:h-16 lg:h-20 shrink-0 bg-gradient-to-r from-[#E8F0FE] via-[#F0F5FF] to-[#E1ECFE] border-b border-blue-200/80 px-3.5 sm:px-5 lg:pl-11 lg:pr-6 flex items-center justify-between gap-2 z-20 transition-shadow duration-200 ${
            isBoardScrolled
              ? 'shadow-[0_8px_20px_-8px_rgba(11,30,59,0.15)]'
              : 'shadow-xs'
          }`}
        >
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            {/* 모바일 전용 메뉴 열기 버튼 (+ 미확인 알림 도트) */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              title="메뉴 열기"
              className="lg:hidden relative shrink-0 p-2 -ml-1 rounded-xl bg-white/85 hover:bg-white border border-blue-200/80 text-[#0B1E3B] shadow-2xs cursor-pointer"
            >
              <Menu className="w-4 h-4" />
              {totalMobileBadge > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-[#E8F0FE]" />
              )}
            </button>

            <span className="hidden sm:inline-block w-1.5 h-5 rounded-full bg-blue-600 shrink-0" />
            <h1 className="text-sm sm:text-base font-extrabold text-[#0B1E3B] tracking-tight truncate">
              {menuTitleMap[activeMenu]}
            </h1>
          </div>

          <div className="shrink-0 px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl bg-white/80 border border-blue-200/70 text-[11px] sm:text-xs text-slate-600 font-semibold shadow-2xs">
            <span className="hidden sm:inline">{COMPANY_INFO.koName} · </span>
            <strong className="text-blue-700">{user.branch}</strong>
          </div>
        </header>

        {/* 본문 스크롤 래퍼 (PC에서만 lg:pl-5 적용) */}
        <div className="relative flex-1 min-h-0 flex flex-col overflow-hidden lg:pl-5">
          {/* 스크롤 내릴 때만 헤더 바로 아래에 얇게 켜지는 마이크로 블러 페이드 */}
          <div
            className={`pointer-events-none absolute top-0 left-0 right-3 h-4 bg-gradient-to-b from-[#EBF2FC]/90 via-[#EBF2FC]/35 to-transparent backdrop-blur-[1.5px] z-10 transition-opacity duration-200 ${
              isBoardScrolled ? 'opacity-100' : 'opacity-0'
            }`}
          />

          <main
            onScroll={(e) => setIsBoardScrolled(e.currentTarget.scrollTop > 4)}
            className="custom-scrollbar flex-1 min-h-0 w-full overflow-y-auto"
          >
            <div className="max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-24 xl:pb-10 grid grid-cols-1 xl:grid-cols-12 gap-4 sm:gap-6 items-start">
              {/* 선택된 사이드바 메뉴에 따른 화면 전환 (대시보드 8칸 / 외 모든 메뉴 12칸 풀와이드) */}
              <section
                className={
                  activeMenu === 'dashboard'
                    ? 'xl:col-span-8 min-w-0'
                    : 'xl:col-span-12 min-w-0'
                }
              >
          {activeMenu === 'dashboard' && (
              <DashboardHome
                user={user}
                scopedRequests={scopedRequests}
                pendingCount={pendingCount}
                completedCount={completedCount}
                onNavigate={setActiveMenu}
              />
            )}

            {activeMenu === 'scheduler' && (
              <ScheduleBoard
                user={user}
                schedules={schedules}
                notices={notices}
                scopedRequests={scopedRequests}
                memberUsers={memberUsers}
                onNavigate={setActiveMenu}
              />
            )}

            {activeMenu === 'notices' && (
              <NoticeBoard user={user} notices={notices} />
            )}

            {activeMenu === 'req-active' && (
              <RequestBoard
                user={user}
                requests={requests}
                mode="active"
                externalFormModal={externalFormModal}
                setExternalFormModal={setExternalFormModal}
              />
            )}

            {activeMenu === 'req-history' && (
              <RequestBoard
                user={user}
                requests={requests}
                mode="history"
                externalFormModal={externalFormModal}
                setExternalFormModal={setExternalFormModal}
              />
            )}

            {activeMenu === 'att-upload' && (
              <AttendanceBoard
                user={user}
                reports={scopedAttendance}
                mode="active"
              />
            )}

            {activeMenu === 'att-history' && (
              <AttendanceBoard
                user={user}
                reports={scopedAttendance}
                mode="history"
              />
            )}

            {activeMenu === 'surveys' && isMaster && (
              <SurveyBoard user={user} surveys={surveys} />
            )}

            {activeMenu === 'user-approval' && isMaster && (
              <UserApprovalBoard memberUsers={memberUsers} />
            )}

            {activeMenu === 'user-list' && isMaster && (
              <MemberManageBoard memberUsers={memberUsers} />
            )}
          </section>

              {/* AI 업무 비서: PC(xl) 대시보드에서는 우측 4칸 고정, 모바일 및 타 메뉴에서는 플로팅 팝업 */}
              <aside
                className={
                  activeMenu === 'dashboard'
                    ? `fixed inset-x-3 bottom-[144px] sm:left-auto sm:right-6 sm:w-[390px] h-[min(510px,calc(100dvh-10.5rem))] z-40 origin-bottom-right ${
                        enableAiAnim
                          ? 'transition-[opacity,transform] duration-200 ease-out xl:transition-none'
                          : 'transition-none'
                      } ${
                        isAiFloatingOpen
                          ? 'opacity-100 scale-100 translate-y-0 shadow-2xl'
                          : 'opacity-0 scale-95 translate-y-3 pointer-events-none invisible'
                      } xl:static xl:inset-auto xl:z-auto xl:w-auto xl:h-auto xl:col-span-4 xl:sticky xl:top-6 xl:opacity-100 xl:scale-100 xl:translate-y-0 xl:pointer-events-auto xl:visible xl:shadow-none`
                    : `fixed inset-x-3 bottom-[144px] sm:left-auto sm:right-6 sm:w-[390px] h-[min(520px,calc(100dvh-10.5rem))] z-40 origin-bottom-right ${
                        enableAiAnim
                          ? 'transition-[opacity,transform] duration-200 ease-out'
                          : 'transition-none'
                      } ${
                        isAiFloatingOpen
                          ? 'opacity-100 scale-100 translate-y-0 shadow-2xl'
                          : 'opacity-0 scale-95 translate-y-3 pointer-events-none invisible'
                      }`
                }
              >
                <div
                  className={
                    activeMenu === 'dashboard'
                      ? 'h-full xl:h-[calc(100dvh-12rem)] relative'
                      : 'h-full relative'
                  }
                >
                  {/* 플로팅 팝업 상태일 때 외곽 우측 상단 닫기 버튼 (PC 대시보드 고정 모드에서는 숨김) */}
                  {isAiFloatingOpen && (
                    <button
                      type="button"
                      onClick={() => {
                        setEnableAiAnim(true);
                        setIsAiFloatingOpen(false);
                      }}
                      title="AI 비서 접기"
                      className={`${
                        activeMenu === 'dashboard' ? 'xl:hidden ' : ''
                      }absolute -top-2.5 -right-2 z-20 w-7 h-7 rounded-full bg-blue-600 hover:bg-blue-500 text-white border-2 border-white shadow-md flex items-center justify-center transition cursor-pointer`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <RamosAiPanel
                    user={user}
                    scopedRequests={scopedRequests}
                    notices={notices}
                    scopedAttendance={scopedAttendance}
                    pendingUserCount={pendingUserCount}
                    surveys={surveys}
                    surveyResponses={surveyResponses}
                    onNavigate={(targetMenu) => {
                      setActiveMenu(targetMenu);
                      setIsAiFloatingOpen(false);
                    }}
                    onOpenRequestModal={(prefillData) =>
                      setExternalFormModal({
                        isOpen: true,
                        prefill: prefillData,
                      })
                    }
                  />
                </div>
              </aside>
            </div>
          </main>
        </div>
      </div>

      {/* Ramos AI 플로팅 토글 버튼 (모바일에서는 대시보드 포함 항상 노출 / PC 대시보드에서만 숨김) */}
      <button
        type="button"
        onClick={() => {
          setEnableAiAnim(true);
          setIsAiFloatingOpen((prev) => !prev);
        }}
        className={`fixed bottom-[86px] sm:bottom-[92px] right-4 sm:right-6 z-40 h-11 sm:h-12 px-3.5 sm:px-4 rounded-full font-extrabold text-xs flex items-center gap-2 transition-all duration-250 ease-out cursor-pointer ${
          activeMenu === 'dashboard'
            ? 'opacity-100 translate-y-0 scale-100 xl:opacity-0 xl:translate-y-3 xl:scale-90 xl:pointer-events-none'
            : 'opacity-100 translate-y-0 scale-100'
        } ${
          isAiFloatingOpen
            ? 'bg-blue-600 hover:bg-blue-700 text-white ring-4 ring-blue-600/20 shadow-lg'
            : 'bg-[#0B1E3B] hover:bg-[#15325E] text-white border border-blue-400/30 shadow-[0_8px_24px_rgba(11,30,59,0.32)]'
        }`}
      >
        {isAiFloatingOpen ? (
          <>
            <X className="w-4 h-4 text-blue-200" />
            <span>AI 접기</span>
          </>
        ) : (
          <>
            <Sparkles className="w-4 h-4 text-sky-400" />
            <span>Ramos AI</span>
          </>
        )}
      </button>

      {/* 우측 하단 실시간 플로팅 메신저 (MASTER ↔ MEMBER 1:1 및 단체 초대) */}
      <FloatingMessenger user={user} memberUsers={memberUsers} />
    </div>
  );
}
