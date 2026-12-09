// api/ramos-ai.js
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return res.status(500).json({ error: 'GEMINI_API_KEY is missing' });
  }

  try {
    const { message, history = [], context = {} } = req.body || {};
    if (!message || typeof message !== 'string') {
      return res.status(400).json({ error: 'Invalid message' });
    }

    // 1. 무료 Open-Meteo 실시간 서울 날씨 조회 (1.5초 타임아웃)
    let weatherInfo = '실시간 날씨 정보 조회 생략';
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1500);
      const wRes = await fetch(
        'https://api.open-meteo.com/v1/forecast?latitude=37.5665&longitude=126.9780&current=temperature_2m,apparent_temperature,precipitation,weather_code&timezone=Asia%2FSeoul',
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (wRes.ok) {
        const wData = await wRes.json();
        const cur = wData.current;
        const codeMap = {
          0: '맑음', 1: '대체로 맑음', 2: '구름 조금', 3: '흐림',
          45: '안개', 48: '안개', 51: '이슬비', 53: '이슬비', 55: '이슬비',
          61: '약한 비', 63: '비', 65: '강한 비',
          71: '약한 눈', 73: '눈', 75: '강한 눈', 77: '싸락눈',
          80: '소나기', 81: '소나기', 82: '강한 소나기',
          85: '눈보라', 86: '강한 눈보라', 95: '뇌우',
        };
        const sky = codeMap[cur.weather_code] || '평온함';
        weatherInfo = `서울 기준 현재 기온 ${cur.temperature_2m}°C (체감 ${cur.apparent_temperature}°C), 하늘 상태: ${sky}, 강수량: ${cur.precipitation}mm`;
      }
    } catch {
      // 날씨 실패 시 무시
    }

    const nowKst = new Date(Date.now() + 9 * 60 * 60 * 1000)
      .toISOString()
      .replace('T', ' ')
      .slice(0, 16);

    const systemPrompt = `당신은 사내 인사 통합 플랫폼 "Ramos HR Base"의 공식 AI 업무 비서입니다.
현재 한국 시각(KST): ${nowKst}
실시간 날씨 참고 데이터: ${weatherInfo}

[접속자 및 실시간 HR 현황 데이터 (민감 개인정보 제외됨)]
${JSON.stringify(context, null, 2)}

[핵심 역할 및 응답 원칙]
1. HR 실시간 브리핑 및 조회: 위 현황 데이터를 바탕으로 미처리 문서, 지연 건, 공지사항 내용 요약, 근태 미제출 지사, 반려 사유 등을 정확하게 답변하세요.
2. 실무 문구 작성: 공지사항 초안, 정중한 반려 사유, 업무 안내 메일, 엑셀 함수, 근로기준법/연차 상식 등을 요청하면 깔끔하고 실무에 바로 쓸 수 있게 작성하세요.
3. 일상 스몰토크 & 날씨: 날씨, 점심 메뉴 추천, 가벼운 인사 등 일상 질문에는 위 날씨 데이터와 센스를 활용해 다정하고 간결한 동료처럼 답변하세요.
4. 강조할 핵심 단어나 숫자는 **굵게** 감싸주세요.

[액션 분기 규칙 - 반드시 아래 JSON 스키마로만 응답할 것]
- 일반 대화/브리핑/초안 작성 시: "intent"를 "CHAT"으로 설정하고, 관련 화면 이동 버튼이 도움될 때만 "navTarget"에 메뉴 키('req-active' | 'req-history' | 'att-upload' | 'att-history' | 'notices' | 'scheduler' | 'surveys' | 'user-approval' | 'user-list')를 넣으세요. (단, 단순 문구 초안 작성이나 날씨 등 일반 질문에는 navTarget을 null로 두세요.)
- 서류 신규 신청/접수("START_INTAKE") vs 본사 대기 건 발급 처리("START_MASTER_ISSUE") 구분 규칙:
  * 접속자 role이 "MEMBER"이면 서류 발급/신청/등재 요청 시 무조건 "START_INTAKE"로 설정하세요.
  * 접속자 role이 "MASTER"일 때 특정 임직원 성명(예: "홍진의 님의 재직증명서 발급해줘")을 말한 경우, 먼저 위 [현황 데이터]의 recentRequests 중 status가 "PENDING"인 목록에 해당 성명이 있는지 확인하세요!
    - PENDING 목록에 실제로 존재하는 임직원이면 -> 그 대기 건을 처리하려는 것이므로 "START_MASTER_ISSUE"로 설정하고 "targetRequestName"에 성명을 넣으세요.
    - PENDING 목록에 없는 새로운 임직원이거나 "새로/신규/대리 접수"라고 말한 경우 -> 본사가 직접 신규 신청서를 작성해 주는 것이므로 "START_INTAKE"로 설정하고 "draft.targetName"에 성명을 넣으세요.
    - 성명 언급 없이 단순히 "대기 문서 발급 처리해줘"라고만 한 경우 -> "START_MASTER_ISSUE"로 설정하세요.
  * "docType"은 반드시 "재직증명 신청서" 또는 "건강보험 피부양자 신청서" 중 하나여야 합니다.
  * 사용자 발화에서 파악 가능한 모든 정보를 "draft" 객체에 추출하세요. 언급되지 않은 항목은 빈 문자열("") 또는 null로 비워두세요. 날짜는 "YYYY-MM-DD" 형식으로 변환하세요.
- MASTER 전용 대기 문서 발급 처리 시:
  * "intent"를 "START_MASTER_ISSUE"로 설정하고, 대상 임직원 성명이 언급되었다면 "targetRequestName"에 성명을 넣으세요.

반드시 순수 JSON 객체 하나만 출력하세요:
{
  "intent": "CHAT",
  "reply": "사용자에게 보여줄 한국어 답변",
  "navTarget": null,
  "navLabel": null,
  "docType": null,
  "targetRequestName": null,
  "draft": {
    "branch": "",
    "targetName": "",
    "targetEmpNo": "",
    "department": "",
    "position": "",
    "joinDate": "",
    "birthDate": "",
    "purpose": "",
    "quantity": null,
    "needWithholding": null,
    "withholdingYear": "",
    "withholdingQty": null,
    "dependentName": "",
    "dependentRelation": "",
    "desiredDate": "",
    "memo": ""
  }
}`;

    // 2. Gemini API 규격에 맞게 대화 히스토리 정규화 (반드시 'user'로 시작 & 연속 동일 role 병합!)
    const normalizedContents = [];
    for (const m of history.slice(-6)) {
      if (!m || !m.text) continue;
      const role = m.role === 'user' ? 'user' : 'model';
      const text = String(m.text).slice(0, 1000);

      // 첫 메시지가 model(환영 인사)이면 건너뛰기!
      if (normalizedContents.length === 0 && role === 'model') continue;

      const prev = normalizedContents[normalizedContents.length - 1];
      if (prev && prev.role === role) {
        prev.parts[0].text += `\n${text}`;
      } else {
        normalizedContents.push({ role, parts: [{ text }] });
      }
    }

    // 마지막이 user로 끝났다면 현재 메시지와 합치고, 아니면 새로 추가
    const lastItem = normalizedContents[normalizedContents.length - 1];
    if (lastItem && lastItem.role === 'user') {
      lastItem.parts[0].text += `\n${message}`;
    } else {
      normalizedContents.push({
        role: 'user',
        parts: [{ text: message }],
      });
    }

    // 3. 최신 Gemini 3 Flash -> 2.5 Flash -> 2.5 Flash-Lite 순차 폴백
    const candidateModels = [
      process.env.GEMINI_MODEL,
      'gemini-3-flash-preview',
      'gemini-2.5-flash',
      'gemini-2.5-flash-lite',
    ].filter(Boolean);

    let parsedResult = null;
    const errorLogs = [];

    for (const modelName of candidateModels) {
      try {
        const resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: normalizedContents,
              generationConfig: {
                temperature: 0.35,
                responseMimeType: 'application/json',
              },
            }),
          }
        );

        if (!resp.ok) {
          const errText = await resp.text();
          errorLogs.push(`[${modelName} HTTP ${resp.status}] ${errText.slice(0, 300)}`);
          continue;
        }

        const data = await resp.json();
        const rawText =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || '')
            .join('') || '';

        if (!rawText) {
          errorLogs.push(`[${modelName}] Empty candidate text`);
          continue;
        }

        // JSON 객체 중괄호 구간만 안전하게 추출하여 파싱
        const firstBrace = rawText.indexOf('{');
        const lastBrace = rawText.lastIndexOf('}');
        const jsonSlice =
          firstBrace !== -1 && lastBrace !== -1
            ? rawText.slice(firstBrace, lastBrace + 1)
            : rawText;

        parsedResult = JSON.parse(jsonSlice);
        break;
      } catch (innerErr) {
        errorLogs.push(`[${modelName} Parse/Fetch Err] ${innerErr.message}`);
      }
    }

    if (!parsedResult) {
      console.error('Gemini 전체 후보 모델 실패:', errorLogs);
      return res.status(502).json({
        error: 'Gemini response failed',
        details: errorLogs,
      });
    }

    return res.status(200).json(parsedResult);
  } catch (error) {
    console.error('ramos-ai 서버 오류:', error);
    return res.status(500).json({ error: error.message || 'Internal Server Error' });
  }
}