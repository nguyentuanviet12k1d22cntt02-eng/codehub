/**
 * Phát hiện kỹ năng Python thực sự xuất hiện trong một lời giải (spec chấm kỹ năng pha B).
 * Dùng `ast` của Python (Docker backend đã có python3, giống StaticCodeAnalyzer), chạy bất đồng bộ
 * một lần cho cả lô code, có cache theo hash code. Không có Python → trả null, không ném lỗi.
 */
import { execFile, type ExecFileException } from 'child_process';
import { createHash } from 'crypto';
import fs from 'fs';
import path from 'path';

export const DETECTOR_VERSION = 'py-skill-detector/1';

// Mỗi kỹ năng một nhóm luật. Chỉ cộng khi tín hiệu rõ; cấu trúc mơ hồ (vd. lst.pop vs d.pop) dùng suy luận kiểu theo phép gán.
const PYTHON_DETECTOR = String.raw`
import ast, json, sys

STDLIB = {"math","datetime","collections","itertools","functools","pathlib","random","re","json","os","sys","string",
          "statistics","heapq","bisect","time","decimal","fractions","operator","copy","typing","csv","calendar","textwrap"}
STR_ONLY = {"strip","lstrip","rstrip","split","rsplit","join","replace","upper","lower","title","capitalize","startswith",
            "endswith","isdigit","isalpha","isalnum","isspace","isupper","islower","isnumeric","format","zfill","splitlines",
            "swapcase","casefold","center","ljust","rjust","partition","rpartition","encode"}
STR_RETURNS_STR = {"strip","lstrip","rstrip","replace","upper","lower","title","capitalize","zfill","swapcase","casefold",
                   "center","ljust","rjust","format","join"}
LIST_ONLY = {"append","insert","remove","extend","sort","reverse"}
SET_ONLY = {"add","union","intersection","difference","symmetric_difference","issubset","issuperset","discard",
            "intersection_update","difference_update"}
DUNDER = {"__str__","__repr__","__len__","__eq__","__ne__","__lt__","__le__","__gt__","__ge__","__add__","__sub__",
          "__mul__","__iter__","__next__","__getitem__","__setitem__","__contains__","__call__","__hash__","__bool__"}
ANN = {"str":"str","list":"list","List":"list","dict":"dict","Dict":"dict","set":"set","Set":"set"}

def ann_kind(node):
    if isinstance(node, ast.Subscript):
        node = node.value
    if isinstance(node, ast.Name):
        return ANN.get(node.id)
    if isinstance(node, ast.Attribute):
        return ANN.get(node.attr)
    return None

def kind_of(node, kinds):
    if isinstance(node, ast.JoinedStr):
        return "str"
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return "str"
    if isinstance(node, (ast.List, ast.ListComp)):
        return "list"
    if isinstance(node, (ast.Dict, ast.DictComp)):
        return "dict"
    if isinstance(node, (ast.Set, ast.SetComp)):
        return "set"
    if isinstance(node, ast.Name):
        return kinds.get(node.id)
    if isinstance(node, ast.Call):
        f = node.func
        if isinstance(f, ast.Name):
            return {"str":"str","input":"str","list":"list","sorted":"list","dict":"dict","set":"set","frozenset":"set"}.get(f.id)
        if isinstance(f, ast.Attribute):
            if f.attr in ("split","rsplit","splitlines"):
                return "list"
            if f.attr in STR_RETURNS_STR:
                return "str"
            if f.attr == "copy":
                return kind_of(f.value, kinds)
    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Mult)):
        return kind_of(node.left, kinds) or kind_of(node.right, kinds)
    if isinstance(node, ast.Subscript) and isinstance(node.slice, ast.Slice):
        return kind_of(node.value, kinds)
    return None

def infer_kinds(tree):
    kinds = {}
    for _ in range(3):
        for n in ast.walk(tree):
            if isinstance(n, ast.Assign):
                k = kind_of(n.value, kinds)
                if k:
                    for t in n.targets:
                        if isinstance(t, ast.Name):
                            kinds.setdefault(t.id, k)
            elif isinstance(n, ast.AnnAssign) and isinstance(n.target, ast.Name):
                k = ann_kind(n.annotation) or (kind_of(n.value, kinds) if n.value is not None else None)
                if k:
                    kinds.setdefault(n.target.id, k)
            elif isinstance(n, ast.arg) and n.annotation is not None:
                k = ann_kind(n.annotation)
                if k:
                    kinds.setdefault(n.arg, k)
            elif isinstance(n, (ast.For, ast.comprehension)) and isinstance(n.target, ast.Name):
                if kind_of(n.iter, kinds) == "str":
                    kinds.setdefault(n.target.id, "str")
    return kinds

def is_exception_class(c):
    return any(isinstance(b, ast.Name) and (b.id.endswith("Exception") or b.id.endswith("Error")) for b in c.bases)

def parse(code):
    try:
        return ast.parse(code or "")
    except (SyntaxError, ValueError):
        return None

def detect(tree, given_funcs):
    kinds = infer_kinds(tree)
    found = set()
    add = found.add
    funcs = {n.name for n in ast.walk(tree) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
    classes = [n for n in ast.walk(tree) if isinstance(n, ast.ClassDef)]
    methods = {c.name: {m.name for m in c.body if isinstance(m, (ast.FunctionDef, ast.AsyncFunctionDef))} for c in classes}
    loops = [n for n in ast.walk(tree) if isinstance(n, (ast.For, ast.While))]
    in_loop = {id(x) for l in loops for b in (l.body,) for s in b for x in ast.walk(s)}

    for n in ast.walk(tree):
        # Cơ bản: biến, kiểu, toán tử
        if isinstance(n, (ast.Assign, ast.AnnAssign, ast.AugAssign)):
            add("PY-BASICS-01")
        if isinstance(n, (ast.BinOp, ast.AugAssign)) and isinstance(n.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.FloorDiv, ast.Mod, ast.Pow)):
            add("PY-BASICS-03")
        if isinstance(n, (ast.BoolOp, ast.Compare)) or (isinstance(n, ast.UnaryOp) and isinstance(n.op, ast.Not)):
            add("PY-BASICS-03")
        if isinstance(n, ast.BinOp) and isinstance(n.op, (ast.BitOr, ast.BitAnd, ast.BitXor, ast.Sub)):
            if "set" in (kind_of(n.left, kinds), kind_of(n.right, kinds)):
                add("PY-SET-01")
        if isinstance(n, ast.Compare):
            for op, right in zip(n.ops, n.comparators):
                if isinstance(op, (ast.In, ast.NotIn)):
                    k = kind_of(right, kinds)
                    add({"dict":"PY-DICT-02","list":"PY-LIST-01","set":"PY-SET-01","str":"PY-STRING-01"}.get(k, "PY-BASICS-03"))

        # Điều khiển luồng
        if isinstance(n, (ast.If, ast.IfExp)):
            add("PY-FLOW-01")
        if isinstance(n, ast.While):
            add("PY-FLOW-02")
            if n.orelse:
                add("PY-FLOW-04")
        if isinstance(n, ast.For):
            add("PY-FLOW-03")
            if n.orelse:
                add("PY-FLOW-04")
            if kind_of(n.iter, kinds) == "str":
                add("PY-STRING-01")
        if isinstance(n, (ast.For, ast.comprehension)):
            it = n.iter
            if isinstance(it, ast.Call) and isinstance(it.func, ast.Attribute) and it.func.attr in ("items","keys","values"):
                add("PY-DICT-03")
        if isinstance(n, (ast.Break, ast.Continue)) or (isinstance(n, ast.Pass) and id(n) in in_loop):
            add("PY-FLOW-04")

        # Chỉ mục, slicing
        if isinstance(n, ast.Subscript):
            k = kind_of(n.value, kinds)
            is_slice = isinstance(n.slice, ast.Slice)
            if k == "str":
                add("PY-STRING-01")
            elif k == "list":
                add("PY-LIST-02" if is_slice else "PY-LIST-01")
            elif k == "dict":
                add("PY-DICT-01")
        if isinstance(n, ast.Delete):
            for t in n.targets:
                if isinstance(t, ast.Subscript) and kind_of(t.value, kinds) == "dict":
                    add("PY-DICT-01")
                elif isinstance(t, ast.Subscript):
                    add("PY-LIST-01")

        # Cấu trúc dữ liệu
        if isinstance(n, ast.List):
            add("PY-LIST-01")
        if isinstance(n, (ast.ListComp, ast.GeneratorExp)):
            add("PY-LIST-03")
        if isinstance(n, ast.Tuple) and isinstance(n.ctx, ast.Store):
            add("PY-TUPLE-01")
        if isinstance(n, ast.Starred) and isinstance(n.ctx, ast.Store):
            add("PY-TUPLE-01")
        if isinstance(n, ast.Dict):
            add("PY-DICT-01")
        if isinstance(n, ast.DictComp):
            add("PY-DICT-03")
        if isinstance(n, (ast.Set, ast.SetComp)):
            add("PY-SET-01")
        if isinstance(n, ast.JoinedStr):
            add("PY-STRING-02")

        # Lời gọi hàm và phương thức
        if isinstance(n, ast.Call):
            f = n.func
            name = f.id if isinstance(f, ast.Name) else None
            attr = f.attr if isinstance(f, ast.Attribute) else None
            recv = kind_of(f.value, kinds) if attr else None
            has_key = any(k.arg == "key" for k in n.keywords)
            if name in ("print", "input"):
                add("PY-BASICS-01")
            if name in ("int", "float", "str", "bool", "isinstance", "type"):
                add("PY-BASICS-02")
            if name == "len" and n.args and kind_of(n.args[0], kinds) == "str":
                add("PY-STRING-01")
            if name in ("map", "filter", "reduce") or ((name in ("sorted", "max", "min") or attr == "sort") and has_key):
                add("PY-FUNC-06")
            if name == "open":
                add("PY-IO-01")
            if name == "super":
                add("PY-OOP-03")
            if name in ("set", "frozenset"):
                add("PY-SET-01")
            if name == "dict":
                add("PY-DICT-01")
            if name == "list":
                add("PY-LIST-01")
            if name == "tuple":
                add("PY-TUPLE-01")
            if attr in STR_ONLY or (attr in ("find", "rfind", "count", "index") and recv == "str"):
                add("PY-STRING-02")
            if attr in LIST_ONLY or (attr == "pop" and recv == "list"):
                add("PY-LIST-01")
            if attr == "pop" and recv == "dict":
                add("PY-DICT-01")
            if attr == "copy":
                add({"list":"PY-LIST-02","dict":"PY-DICT-01","set":"PY-SET-01"}.get(recv, "PY-LIST-02") if recv else "PY-LIST-02")
            if attr in ("get", "setdefault"):
                add("PY-DICT-02")
            if attr in ("items", "keys", "values", "update") and recv != "set":
                add("PY-DICT-03")
            if attr in SET_ONLY:
                add("PY-SET-01")
            if name in funcs:
                add("PY-FUNC-01")
                if n.args or n.keywords:
                    add("PY-FUNC-02")
            if any(isinstance(a, ast.Starred) for a in n.args) or any(k.arg is None for k in n.keywords):
                add("PY-FUNC-05")

        # Hàm
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)) and n.name not in given_funcs:
            if any(isinstance(r, ast.Return) and r.value is not None for r in ast.walk(n)):
                add("PY-FUNC-01")
            if n.args.defaults or any(d is not None for d in n.args.kw_defaults):
                add("PY-FUNC-03")
            if n.args.vararg or n.args.kwarg:
                add("PY-FUNC-05")
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if n.name in DUNDER:
                add("PY-OOP-06")
            for d in n.decorator_list:
                if isinstance(d, ast.Name) and d.id == "property":
                    add("PY-OOP-05")
        if isinstance(n, ast.Lambda):
            add("PY-FUNC-06")
        if isinstance(n, (ast.Global, ast.Nonlocal)):
            add("PY-FUNC-04")

        # Ngoại lệ, file, module
        if isinstance(n, ast.Try) or type(n).__name__ == "TryStar":
            if n.handlers:
                add("PY-EXC-01")
            if n.finalbody or n.orelse:
                add("PY-EXC-02")
        if isinstance(n, ast.Raise):
            add("PY-EXC-03")
        if isinstance(n, (ast.Import, ast.ImportFrom)):
            add("PY-MODULE-01")
            names = [a.name for a in n.names] if isinstance(n, ast.Import) else [n.module or ""]
            if any(x.split(".")[0] in STDLIB for x in names):
                add("PY-MODULE-02")
        if isinstance(n, ast.Compare) and isinstance(n.left, ast.Name) and n.left.id == "__name__":
            add("PY-MODULE-01")

        # Hướng đối tượng
        if isinstance(n, ast.ClassDef):
            if is_exception_class(n):
                add("PY-EXC-03")
                continue
            add("PY-OOP-01")
            if any(isinstance(s, (ast.Assign, ast.AnnAssign)) for s in n.body):
                add("PY-OOP-02")
            bases = [b.id for b in n.bases if isinstance(b, ast.Name) and b.id != "object"]
            if bases:
                add("PY-OOP-03")
                own = methods.get(n.name, set()) - {"__init__"}
                if any(own & methods.get(b, set()) for b in bases):
                    add("PY-OOP-04")
        if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "self":
            if n.attr.startswith("_") and not n.attr.endswith("__"):
                add("PY-OOP-05")
    return sorted(found)

def used(pair):
    # Kỹ năng học viên tự viết: có trong lời giải, không có sẵn trong code mẫu.
    # Hàm đã khai báo sẵn trong code mẫu (vd. def solution) không được tính là kỹ năng định nghĩa hàm.
    tree = parse(pair.get("code"))
    if tree is None:
        return None
    starter = parse(pair.get("starter")) or ast.parse("")
    given = {n.name for n in ast.walk(starter) if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef))}
    return sorted(set(detect(tree, given)) - set(detect(starter, set())))

pairs = json.loads(sys.stdin.buffer.read().decode("utf-8"))
print(json.dumps([used(p) for p in pairs]))
`;

const CACHE_LIMIT = 5000;
const cache = new Map<string, string[] | null>();
let warned = false;

export interface SolutionPair { code: string; starter?: string | null }

const keyOf = (pair: SolutionPair) => createHash('sha1').update(pair.code).update('\u0000').update(pair.starter || '').digest('hex');

function pythonCommands(): string[] {
    if (process.env.SKILL_DETECTOR_PYTHON) return [process.env.SKILL_DETECTOR_PYTHON];
    const venv = path.join(process.cwd(), '.venv/Scripts/python.exe');
    // Docker backend có "python" (symlink tới python3); máy Linux khác có thể chỉ có "python3".
    return [...(fs.existsSync(venv) ? [venv] : []), 'python', 'python3'];
}

function runWith(command: string, input: string): Promise<{ stdout: string } | { error: ExecFileException }> {
    return new Promise(resolve => {
        const child = execFile(command, ['-I', '-X', 'utf8', '-c', PYTHON_DETECTOR], {
            encoding: 'utf-8',
            env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
            timeout: 8000,
            maxBuffer: 8 * 1024 * 1024,
        }, (error, stdout) => resolve(error ? { error } : { stdout }));
        child.stdin?.on('error', () => undefined);
        child.stdin?.end(input);
    });
}

async function runDetector(pairs: SolutionPair[]): Promise<(string[] | null)[] | null> {
    const input = JSON.stringify(pairs.map(pair => ({ code: pair.code, starter: pair.starter || '' })));
    let lastError: ExecFileException | null = null;
    for (const command of pythonCommands()) {
        const result = await runWith(command, input);
        if ('error' in result) {
            lastError = result.error;
            if (result.error.code === 'ENOENT') continue;
            break;
        }
        try {
            const parsed = JSON.parse(result.stdout.trim());
            return Array.isArray(parsed) && parsed.length === pairs.length ? parsed : null;
        } catch {
            return null;
        }
    }
    if (!warned) console.warn(`[skillDetector] không chạy được trình phân tích Python: ${lastError?.message}`);
    warned = true;
    return null;
}

/**
 * Kỹ năng học viên tự viết trong từng lời giải: có trong code nộp nhưng không có sẵn trong code mẫu.
 * null: lời giải lỗi cú pháp hoặc không chạy được Python.
 */
export async function usedSkillsByPair(pairs: SolutionPair[]): Promise<(string[] | null)[]> {
    const keys = pairs.map(keyOf);
    const missing = [...new Set(keys.filter(key => !cache.has(key)))];
    if (missing.length) {
        const results = await runDetector(missing.map(key => pairs[keys.indexOf(key)]));
        if (!results) return pairs.map(() => null);
        missing.forEach((key, index) => {
            if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
            cache.set(key, results[index]);
        });
    }
    return keys.map(key => cache.get(key) ?? null);
}

export function __clearSkillDetectorCacheForTests() {
    cache.clear();
    warned = false;
}
