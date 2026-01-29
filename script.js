/**
 * 📅 PDF 시간표 제작기 - Core Script
 * 파스텔 테마 / 양방향 삭제 / 강화된 텍스트 필터링 포함
 */

const days = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const dayMap = { "월": "Mon", "화": "Tue", "수": "Wed", "목": "Thu", "금": "Fri" };
const timetable = document.getElementById("timetable");
const classList = document.getElementById("classList");
const loadingText = document.getElementById("loadingText");
let totalCredits = 0;

// PDF.js 워커 설정
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.4.120/pdf.worker.min.js';

/** 1. 초기화 및 테이블 생성 */
function init() {
    initTable();
}

function initTable() {
    timetable.innerHTML = "";
    // 상단 요일 헤더
    timetable.appendChild(document.createElement("div")); // 빈 칸
    days.forEach(d => {
        const h = document.createElement("div");
        h.className = "time";
        h.innerText = d;
        timetable.appendChild(h);
    });

    // 시간행 생성 (08시 ~ 20시)
    for (let i = 8; i <= 20; i++) {
        const t = document.createElement("div");
        t.className = "time";
        t.innerText = `${i < 10 ? '0' + i : i}:00`;
        timetable.appendChild(t);
        
        days.forEach(day => {
            const cell = document.createElement("div");
            cell.className = "cell";
            cell.dataset.day = day;
            cell.dataset.time = i;
            timetable.appendChild(cell);
        });
    }
}

/** 2. 과목명 정밀 필터링 (cleanName) */
function cleanName(str) {
    if (!str) return "";
    let name = str;

    // A. 알려주신 파편 노이즈 및 기호 제거
    const junkPatterns = [
        "B)", ")ㅇㅈㄹ", "ㅇㅈㄹ", "랙)", "tive Lab)", "HYLIVE담", "우석강당",
        "A)", "C)", "D)", "E)", "F)", "G)", "H)", "I)"
    ];
    junkPatterns.forEach(junk => { name = name.split(junk).join(""); });

    // B. 괄호 및 특수 기호 내용 삭제
    name = name.replace(/\(.*?\)|\[.*?\]|\<.*?\>/g, "");

    // C. 강의실/학수번호 패턴 제거 (한글/영문 1자 + 숫자 조합)
    name = name.replace(/[가-힣A-Z]\d{3,4}/g, "");
    name = name.replace(/[A-Z]{2,3}\d{3,4}/g, "");

    // D. 불필요한 학사 용어 삭제 ('과학과' 보존을 위해 '학과' 단독 삭제 지양)
    const metaWords = ["교양필수", "교양선택", "전공필수", "전공선택", "이수구분", "수강신청", "학년", "분반", "미지정"];
    metaWords.forEach(word => { name = name.split(word).join(""); });

    // E. 핵심: 한글, 영문, 공백을 제외한 모든 기호 및 숫자 제거 (B)의 ) 등을 처리)
    name = name.replace(/[^가-힣a-zA-Z\s]/g, "");

    // F. 공백 정리
    name = name.replace(/\s+/g, " ").trim();

    // G. 깨진 단어 복원 (안전장치)
    if (name.includes("과종교의대화") || name === "과학과종교의") name = "과학과종교의대화";
    if (name.includes("뇌과ESG")) name = "뇌과학과ESG실천";

    return name;
}

/** 3. 스마트 PDF 텍스트 파싱 (smartParse) */
function smartParse(arr) {
    const seen = new Set();
    
    for (let i = 0; i < arr.length; i++) {
        // 1. 독립적인 요일 글자 찾기 (과목명 앞뒤의 노이즈와 분리)
        // 한 글자이면서 요일 맵에 존재하고, 앞뒤가 요일과 무관한 데이터일 때만 타겟팅
        if (dayMap[arr[i]] && arr[i].length === 1) {
            const day = dayMap[arr[i]];
            let period = ""; 
            let crd = 0;

            // 2. 해당 요일 주변에서 '교시' 정보(~ 포함) 탐색
            for (let j = i - 3; j < i + 10; j++) {
                if (arr[j] && /^\d+[\s~-]+\d+$/.test(arr[j])) {
                    period = arr[j];
                    break;
                }
            }

            if (period) {
                let name = "";
                // 3. 요일/교시 정보보다 앞서 나오는 텍스트를 과목명으로 채택
                // 탐색 범위를 위쪽으로 훑으며 가장 적합한 이름 찾기
                for (let k = i - 1; k > i - 20; k--) {
                    if (!arr[k]) continue;
                    
                    // 학점(숫자만 있는 경우) 추출
                    if (!crd && (arr[k] === "1" || arr[k] === "2" || arr[k] === "3")) {
                        crd = parseInt(arr[k]);
                        continue;
                    }

                    let cleaned = cleanName(arr[k]);
                    // 교수 이름(3자)이나 학점 숫자가 아닌 유효한 긴 명칭 찾기
                    if (cleaned && cleaned.length >= 2 && !/^[가-힣]{3}$/.test(cleaned)) {
                        name = cleaned;
                        break; 
                    }
                }
                
                // 학점이 안 찾아졌다면 기본값 3 부여
                if (!crd) crd = 3;

                const [sP, eP] = period.split(/[~-]/).map(n => parseInt(n));
                const startH = sP + 8;
                const hours = (eP - sP) + 1;

                // 4. 최종 검증: 요일과 시간이 겹치지 않게 등록
                if (name && !seen.has(`${name}-${day}-${startH}`)) {
                    addToList(name, day, startH, hours, crd);
                    seen.add(`${name}-${day}-${startH}`);
                }
            }
        }
    }
}

/** 4. 과목 선택/삭제 로직 */
function removeCourse(id, crd, listItem) {
    const box = document.querySelector(`.in-table-box[data-id="${id}"]`);
    if (box) box.remove();
    if (listItem) listItem.classList.remove("selected");
    totalCredits -= crd;
    document.getElementById("totalCredits").innerText = totalCredits;
}

function addToList(name, day, start, hours, crd) {
    const div = document.createElement("div");
    div.className = "list-item";
    const dataId = `${name}-${day}-${start}`;
    div.innerHTML = `<strong>${name}</strong> <span style="font-size:11px; color:#e67e22">[${crd}학점]</span><br><small>${day} / ${start}:00</small>`;
    
    div.onclick = () => {
        if (div.classList.contains("selected")) {
            removeCourse(dataId, crd, div);
        } else {
            const cell = document.querySelector(`.cell[data-day="${day}"][data-time="${start}"]`);
            if (cell.children.length > 0) return alert("이미 해당 시간에 수업이 있습니다!");
            
            const box = document.createElement("div");
            box.className = "in-table-box";
            box.dataset.id = dataId;
            box.innerText = name;
            box.style.backgroundColor = getSubjectColor(name);
            box.style.height = `${(hours * 48) - 2}px`;

            box.onclick = (e) => {
                e.stopPropagation();
                removeCourse(dataId, crd, div);
            };

            cell.appendChild(box);
            div.classList.add("selected");
            totalCredits += crd;
            document.getElementById("totalCredits").innerText = totalCredits;
        }
    };
    classList.appendChild(div);
}

/** 5. 유틸리티 (색상, PDF 로드, 검색) */
function getSubjectColor(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) hash = name.charCodeAt(i) + ((hash << 5) - hash);
    const h = Math.abs(hash) % 360;
    return `hsl(${h}, 75%, 88%)`; // 파스텔톤
}

document.getElementById('pdfInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    loadingText.style.display = "inline";
    classList.innerHTML = "";
    
    const reader = new FileReader();
    reader.onload = async function() {
        const typedarray = new Uint8Array(this.result);
        const pdf = await pdfjsLib.getDocument(typedarray).promise;
        let content = [];
        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const text = await page.getTextContent();
            text.items.forEach(item => content.push(item.str.trim()));
        }
        smartParse(content);
        loadingText.style.display = "none";
    };
    reader.readAsArrayBuffer(file);
});

document.getElementById("subjectSearch").addEventListener("input", (e) => {
    const term = e.target.value.toLowerCase();
    document.querySelectorAll(".list-item").forEach(item => {
        item.style.display = item.innerText.toLowerCase().includes(term) ? "block" : "none";
    });
});

document.getElementById("exportBtn").onclick = () => {
    html2canvas(document.getElementById("captureArea")).then(canvas => {
        const link = document.createElement("a");
        link.download = "my-timetable.png";
        link.href = canvas.toDataURL("image/png");
        link.click();
    });
};

document.getElementById("clearAllBtn").onclick = () => {
    document.querySelectorAll(".in-table-box").forEach(box => box.remove());
    document.querySelectorAll(".list-item").forEach(item => item.classList.remove("selected"));
    totalCredits = 0;
    document.getElementById("totalCredits").innerText = totalCredits;
};

// 가동
init();