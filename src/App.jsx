import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, query, orderBy } from 'firebase/firestore';
import { Sparkles } from 'lucide-react';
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
import { COMPANY_INFO, ROLES } from './constants';

export default function App() {
  const [user, setUser] = useState(null);
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);
  const [activeMenu, setActiveMenu] = useState('dashboard'); // 'dashboard' | 'requests' | 'users'
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);

  // Firestore 실시간 신청 목록 및 지사 계정 상태
  const [requests, setRequests] = useState([]);
  const [memberUsers, setMemberUsers] = useState([]);
  const [notices, setNotices] = useState([]);
  const [attendanceReports, setAttendanceReports] = useState([]);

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
    dashboard: '통합 대시보드',
    notices: '공지사항',
    'req-active': `${docGroupTitle} / ${isMaster ? '문서 접수 및 발급' : '문서 신청 및 진행'}`,
    'req-history': `${docGroupTitle} / 발급 내역`,
    'att-upload': `근태 관리 / ${isMaster ? '근태 보고 접수 · 확인' : '근태 등록하기'}`,
    'att-history': '근태 관리 / 보고 완료 내역',
    'user-approval': '회원 관리 / 가입 승인 관리',
    'user-list': '회원 관리 / 가입 회원 정보',
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900 flex">
      {/* 좌측 폴딩 사이드바 */}
       <Sidebar
        user={user}
        activeMenu={activeMenu}
        setActiveMenu={setActiveMenu}
        isCollapsed={isSidebarCollapsed}
        setIsCollapsed={setIsSidebarCollapsed}
        pendingCount={pendingCount}
        pendingUserCount={pendingUserCount}
        unreadNoticeCount={unreadNoticeCount}
        pendingAttendanceCount={pendingAttendanceCount}
        onLogout={handleLogout}
      />

      {/* 우측 메인 컨텐츠 컬럼 */}
      <div className="flex-1 flex flex-col min-w-0">
      {/* 상단 슬림 페이지 헤더 */}
        <header className="h-20 bg-gradient-to-r from-[#E8F0FE] via-[#F0F5FF] to-[#E1ECFE] border-b border-blue-200/80 px-6 flex items-center justify-between sticky top-0 z-20 shadow-xs">
          <div className="flex items-center gap-2.5">
            <span className="w-1.5 h-5 rounded-full bg-blue-600" />
            <h1 className="text-base font-extrabold text-[#0B1E3B] tracking-tight">
              {menuTitleMap[activeMenu]}
            </h1>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-white/80 border border-blue-200/70 text-xs text-slate-600 font-semibold shadow-2xs">
            {COMPANY_INFO.koName} · <strong className="text-blue-700">{user.branch}</strong>
          </div>
        </header>

        {/* 본문 + 우측 AI 비서 그리드 */}
        <main className="flex-1 max-w-7xl w-full mx-auto p-6 grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* 선택된 사이드바 메뉴에 따른 화면 전환 (좌측 8칸) */}
          <section className="xl:col-span-8">
          {activeMenu === 'dashboard' && (
              <DashboardHome
                user={user}
                scopedRequests={scopedRequests}
                pendingCount={pendingCount}
                completedCount={completedCount}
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

            {activeMenu === 'user-approval' && isMaster && (
              <UserApprovalBoard memberUsers={memberUsers} />
            )}

            {activeMenu === 'user-list' && isMaster && (
              <MemberManageBoard memberUsers={memberUsers} />
            )}
          </section>

          {/* 우측 고정형 AI 업무 비서 패널 (4칸) */}
          <aside className="xl:col-span-4">
            <div className="bg-[#0B1E3B] text-white rounded-2xl p-5 shadow-lg border border-blue-900/50 flex flex-col h-[530px] sticky top-24">
              <div className="flex items-center gap-2.5 pb-4 border-b border-white/10">
                <div className="p-2 bg-blue-600 rounded-xl shadow-sm">
                  <Sparkles className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="text-sm font-bold">Ramos AI 업무 비서</h3>
                  <p className="text-[11px] text-blue-200/70">
                    {isMaster
                      ? '대기 건 브리핑 · 빠른 검색 지원'
                      : '자연어 한 줄로 문서 신청 자동 실행'}
                  </p>
                </div>
              </div>

              <div className="flex-1 py-4 text-xs text-blue-100/80 flex flex-col justify-center items-center text-center px-3">
                <p className="bg-white/10 border border-white/10 rounded-xl p-3.5 leading-relaxed">
                  💬 예시 명령어:
                  <br />
                  <span className="text-white font-semibold">
                    "김민정님의 은행 제출용 재직증명서를 요청해줘"
                  </span>
                </p>
              </div>

              <div className="pt-3 border-t border-white/10">
                <input
                  type="text"
                  disabled
                  placeholder="AI 봇 연동 대기 중..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white/10 border border-white/15 text-xs text-white placeholder-blue-200/40"
                />
              </div>
            </div>
          </aside>
        </main>
      </div>

      {/* 우측 하단 실시간 플로팅 메신저 (MASTER ↔ MEMBER 1:1 및 단체 초대) */}
      <FloatingMessenger user={user} memberUsers={memberUsers} />
    </div>
  );
}
