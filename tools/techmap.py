"""Auto-translate technique-list blocks (names + page refs) for a chapter. Usage: python -I tools/techmap.py <ch> -> prints JS entries"""
import json, sys, re, glob
sys.stdout.reconfigure(encoding='utf-8')
B = json.loads(open('book.js', encoding='utf-8').read()[len('window.BOOK='):-1])
done = set()
for f in glob.glob('vi/*.js'):
    s = open(f, encoding='utf-8').read()
    done |= set(int(k) for k in re.findall(r'[,{\n]\s*(\d+)\s*:"', s))
M = {
"Acceptance and Evaluation Criteria":"Tiêu chí Chấp nhận và Đánh giá","Backlog Management":"Quản lý Backlog","Balanced Scorecard":"Thẻ điểm Cân bằng",
"Benchmarking and Market Analysis":"Đối sánh và Phân tích Thị trường","Brainstorming":"Động não","Business Capability Analysis":"Phân tích Năng lực Kinh doanh",
"Business Cases":"Business Case","Business Model Canvas":"Business Model Canvas","Business Rules Analysis":"Phân tích Quy tắc Nghiệp vụ",
"Collaborative Games":"Trò chơi Cộng tác","Concept Modelling":"Mô hình hóa Khái niệm","Data Dictionary":"Từ điển Dữ liệu","Data Flow Diagrams":"Sơ đồ Luồng Dữ liệu",
"Data Mining":"Khai phá Dữ liệu","Data Modelling":"Mô hình hóa Dữ liệu","Decision Analysis":"Phân tích Quyết định","Decision Modelling":"Mô hình hóa Quyết định",
"Document Analysis":"Phân tích Tài liệu","Estimation":"Ước lượng","Financial Analysis":"Phân tích Tài chính","Focus Groups":"Nhóm Tập trung",
"Functional Decomposition":"Phân rã Chức năng","Glossary":"Bảng Thuật ngữ","Interface Analysis":"Phân tích Giao diện","Interviews":"Phỏng vấn",
"Item Tracking":"Theo dõi Hạng mục","Lessons Learned":"Bài học Kinh nghiệm","Metrics and Key Performance Indicators (KPIs)":"Số đo và Chỉ số Hiệu suất Chính (KPI)",
"Metrics and Key Performance":"Số đo và Chỉ số Hiệu suất","Indicators (KPIs)":"Chính (KPI)","Mind Mapping":"Sơ đồ Tư duy",
"Non-Functional Requirements Analysis":"Phân tích Yêu cầu Phi chức năng","Non-Functional Requirements":"Phân tích Yêu cầu","Observation":"Quan sát",
"Organizational Modelling":"Mô hình hóa Tổ chức","Prioritization":"Ưu tiên hóa","Process Analysis":"Phân tích Quy trình","Process Modelling":"Mô hình hóa Quy trình",
"Prototyping":"Tạo Mẫu thử","Reviews":"Rà soát","Risk Analysis and Management":"Phân tích và Quản lý Rủi ro","Roles and Permissions Matrix":"Ma trận Vai trò và Quyền hạn",
"Root Cause Analysis":"Phân tích Nguyên nhân Gốc","Scope Modelling":"Mô hình hóa Phạm vi","Sequence Diagrams":"Sơ đồ Tuần tự",
"Stakeholder List, Map, or Personas":"Danh sách, Bản đồ Bên liên quan hoặc Persona","State Modelling":"Mô hình hóa Trạng thái",
"Survey or Questionnaire":"Khảo sát hoặc Bảng hỏi","SWOT Analysis":"Phân tích SWOT","Use Cases and Scenarios":"Use Case và Kịch bản",
"User Stories":"User Story","Vendor Assessment":"Đánh giá Nhà cung cấp","Workshops":"Workshop","Analysis":"Phi chức năng",
"BABOK® Guide Techniques":"Kỹ thuật trong BABOK® Guide",
}
keys = sorted(M, key=len, reverse=True)
pat = re.compile('|'.join(re.escape(k) for k in keys))
ch = B[int(sys.argv[1]) - 1]
for b in ch['blocks']:
    if 'en' not in b or b['id'] in done: continue
    e = re.sub(r'^\.\d+ ', '', b['en']).strip()
    if b['t'] not in ('li', 'p', 'h4', 'h5'): continue
    s = re.sub(r'\(p\. (\d+)\)', r'(tr. \1)', e)
    s2 = pat.sub(lambda m: M[m.group(0)], s)
    rest = re.sub(r'\(tr\. \d+\)|\||\s', '', pat.sub('', s))
    if rest == '' and len(e) < 80:
        pre = re.match(r'^(\.\d+ )', b['en'])
        print(f'{b["id"]}:{json.dumps((pre.group(1) if pre else "") + s2, ensure_ascii=False)},')
