// I am very tired. This is a result of a very long procrastination session and I may have taken it too far. There may be some bugs
// but I am too sleep deprived and depressed to give a damn at this point.
 
enum Operator {
    ADD = "+",
    SUBTRACT = "-",
    MULTIPLY = "*",
    DIVIDE = "/",
}

enum Phase {
    // Entering a digit.
    ENTRY = "entry",
    // An operator is selected and is pending for completion.
    PENDING_OPERATOR = "pending_op",
    // The calculation is done and the result is shown.
    COMPLETE = "complete",
    // An error occurred during the calculation.
    ERROR = "error",
}

interface CalculatorState {
    // Currently entered number buffer (e.g. "12.3", "-0.5"). Empty = no active entry.
    entry: string;
    // Accumulated numeric value (null means empty state).
    acc: number | null;
    // Pending operator.
    operator: Operator | null;
    phase: Phase;
}

const EMPTY_CALCULATOR_STATE: CalculatorState = {
    entry: "",
    acc: null,
    operator: null,
    phase: Phase.ENTRY,
};

type CalculatorStateStack = CalculatorState[];

class CalculatorStateMachine {
    private stack: CalculatorStateStack;

    constructor(initialState: CalculatorState) {
        this.stack = [{ ...initialState }];
    }

    get currentState(): CalculatorState {
        const state = this.stack.at(-1);
        if (!state) throw new Error("The calculator has no state, this is an internal error.");
        return state;
    }

    get entry(): string {
        return this.currentState.entry;
    }

    get acc(): number | null {
        return this.currentState.acc;
    }

    get operator(): Operator | null {
        return this.currentState.operator;
    }

    get phase(): Phase {
        return this.currentState.phase;
    }

    /**
     * Updates the stack. Returns `false` if the update was cancelled.
     */
    private updateStack(cb: (stack: CalculatorStateStack) => CalculatorStateStack | null): boolean {
        // Keep it immutable to avoid accidental external mutations.
        const prev = this.stack.slice();
        const next = cb(prev);

        if (!Array.isArray(next)) {
            return false;
        }

        this.stack = next;
        return true;
    }

    push(newState: CalculatorState) {
        this.updateStack((stack) => [...stack, { ...newState }]);
    }

    update(
        newStateOrCallback:
            | Partial<CalculatorState>
            | ((currentState: CalculatorState) => Partial<CalculatorState> | null)
    ): boolean {
        return this.updateStack((stack) => {
            const currentState = { ...stack.at(-1)! };
            const patch =
                typeof newStateOrCallback === "function"
                    ? newStateOrCallback(currentState)
                    : newStateOrCallback;

            // Abort change
            if (patch === null) {
                return null
            }

            const nextState: CalculatorState = { ...currentState, ...patch };
            return [...stack, nextState];
        });
    }

    /**
     * Rolls back to previous state. Returns `false` if there is no previous state.
     */
    rollback(): boolean {
        if (this.stack.length <= 1) return false;
        this.updateStack((stack) => stack.slice(0, -1));
        return true;
    }

    /**
     * Resets the state of the calculator and reverts it to an initial state.
     */
    reset(initialState?: CalculatorState) {
        const init = initialState ?? this.stack[0];
        if (!init) return;
        this.stack = [{ ...init }];
    }
}

class Calculator {
    private state: CalculatorStateMachine;

    private watchHandlers: ((self: Calculator) => void)[] = [];

    constructor(initialState: CalculatorState) {
        this.state = new CalculatorStateMachine({ ...initialState });
    }

    private fireUpdate() {
        this.watchHandlers.forEach((handler) => handler(this));
    }

    private setError() {
        this.state.update({ ...EMPTY_CALCULATOR_STATE, phase: Phase.ERROR });
        this.fireUpdate();
    }

    private normalizeEntry(entry: string): string {
        // Avoid weird states like "-" or "" rendering oddly
        if (entry === "-") return "";
        return entry;
    }

    // Parse the passed entry as a number. If null there's no entry or it's invalid.
    private parseEntry(entry: string): number | null {
        const normalizedEntry = this.normalizeEntry(entry);

        if (normalizedEntry === "") {
            return null;
        }

        const number = Number(normalizedEntry);

        // Accept only real numbers.
        if (Number.isFinite(number)) {
            return number;
        }

        return null;
    }

    private formatNumber(n: number): string {
        return Number.parseFloat(n.toPrecision(13)).toString();
    }

    private applyOp(a: number, op: Operator, b: number): number {
        switch (op) {
            case Operator.ADD:
                return a + b;
            case Operator.SUBTRACT:
                return a - b;
            case Operator.MULTIPLY:
                return a * b;
            case Operator.DIVIDE:
                return b === 0 ? NaN : a / b;
        }
    }

    watch(hook: (self: Calculator) => void) {
        this.watchHandlers.push(hook);
    }

    reset() {
        this.state.reset({ ...EMPTY_CALCULATOR_STATE });
        this.fireUpdate();
    }

    enterDigit(digit: string) {
        // Validate input, must be a single digit 0-9.
        // TODO: I'm sure there's a more elegant way to do this.
        if (digit.length !== 1 || !["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"].includes(digit)) {
            return;
        }

        this.state.update((currentState) => {
            let next: Partial<CalculatorState> = {};

            // Start fresh if result/error shown
            if (currentState.phase === Phase.COMPLETE || currentState.phase === Phase.ERROR) {
                next = { ...EMPTY_CALCULATOR_STATE };
                currentState = { ...currentState, ...next };
            }

            const currentEntry = currentState.entry;

            let newEntry: string;
            if (currentEntry === "0") {
                newEntry = digit; // strip leading zero
            } else if (currentEntry === "-0") {
                newEntry = "-" + digit;
            } else {
                newEntry = currentEntry + digit;
            }

            return { ...next, entry: newEntry, phase: Phase.ENTRY };
        });

        this.fireUpdate();
    }

    enterDot() {
        const updated = this.state.update((currentState) => {
            let next: Partial<CalculatorState> = {};

            if (currentState.phase === Phase.COMPLETE || currentState.phase === Phase.ERROR) {
                next = { ...EMPTY_CALCULATOR_STATE };
                currentState = { ...currentState, ...next };
            }

            let entry = currentState.entry;

            if (entry === "") {
                entry = "0.";
            } else if (entry === "-") {
                entry = "-0.";
            } else if (entry.includes(".")) {
                // Already has a dot, ignore input.
                return null;
            } else {
                entry = entry + ".";
            }

            return { ...next, entry, phase: Phase.ENTRY };
        });

        if (updated) {
            this.fireUpdate();
        }
    }

    backspace() {
        const { phase, entry } = this.state.currentState;

        if (phase === Phase.ERROR || entry === "") {
            return;
        }

        this.state.update((s) => {
            const slicedEntry = s.entry.slice(0, -1);
            
            // If the result is empty or only the sign remains, reset to empty string
            if (slicedEntry === "-" || slicedEntry === "") {
                return { entry: "", phase: Phase.ENTRY };
            }

            return { entry: slicedEntry, phase: Phase.ENTRY };
        });

        this.fireUpdate();
    }

    toggleSign() {
        const { phase } = this.state.currentState;
        if (phase === Phase.ERROR) return;

        this.state.update((s) => {
            // Prefer toggling entry if present
            if (s.entry !== "") {
                if (s.entry.startsWith("-")) {
                    const stripped = s.entry.slice(1);
                    return { entry: stripped === "" ? "0" : stripped, phase: Phase.ENTRY };
                }

                return { entry: "-" + s.entry, phase: Phase.ENTRY };
            }

            // Otherwise toggle accumulated value
            if (s.acc === null) {
                // (don't show this to the math teacher it hurts my brain already)
                return { acc: -0, phase: Phase.ENTRY };
            }

            return { acc: -s.acc, phase: Phase.ENTRY };
        });

        this.fireUpdate();
    }

    enterOperator(operator: Operator) {
        const updated = this.state.update((currentState) => {
            if (currentState.phase === Phase.ERROR) {
                return null;
            }

            // If user just completed and presses an operator, keep acc and continue chaining.
            if (currentState.phase === Phase.COMPLETE) {
                return { operator, phase: Phase.PENDING_OPERATOR };
            }

            // Commit entry if any
            const entryN = this.parseEntry(currentState.entry);

            // No acc yet
            if (currentState.acc === null) {
                if (entryN === null) {
                    // No entry; treat as "0 op"
                    return { acc: 0, operator, phase: Phase.PENDING_OPERATOR };
                }
                return { acc: entryN, entry: "", operator, phase: Phase.PENDING_OPERATOR };
            }

            // acc exists
            if (entryN === null) {
                // No new entry, user is just changing operator
                return { operator, phase: Phase.PENDING_OPERATOR };
            }

            // acc + pending op + new number => apply old op if any
            if (currentState.operator) {
                const result = this.applyOp(currentState.acc, currentState.operator, entryN);
                if (!Number.isFinite(result)) {
                    // signal error via later step... patch will be ignored, then we set error outside
                    return { phase: Phase.ERROR };
                }
                return { acc: result, entry: "", operator, phase: Phase.PENDING_OPERATOR };
            }

            // acc exists but no pending operator => replace acc with entry
            return { acc: entryN, entry: "", operator, phase: Phase.PENDING_OPERATOR };
        });

        if (!updated) {
            return;
        }

        // If update produced ERROR phase, normalize to error state
        if (this.state.phase === Phase.ERROR) {
            this.setError();
            return;
        }

        this.fireUpdate();
    }

    equals() {
        const updated = this.state.update((currentState) => {
            if (currentState.phase === Phase.ERROR) {
                return null;
            }

            const entryN = this.parseEntry(currentState.entry);

            // If operator and acc exist: compute
            if (currentState.operator && currentState.acc !== null) {
                // Common calculator behavior: if no entry, repeat right side as acc
                const right = entryN !== null ? entryN : currentState.acc;
                const result = this.applyOp(currentState.acc, currentState.operator, right);
                if (!Number.isFinite(result)) {
                    return { phase: Phase.ERROR };
                }

                return { acc: result, entry: "", operator: null, phase: Phase.COMPLETE };
            }

            // No pending operator
            // if entry exists, move it to acc and mark complete
            if (entryN !== null) {
                return { acc: entryN, entry: "", operator: null, phase: Phase.COMPLETE };
            }

            return null;
        });

        if (!updated) {
            return;
        }

        if (this.state.phase === Phase.ERROR) {
            this.setError();
            return;
        }

        this.fireUpdate();
    }

    getDisplayValue(): string {
        const currentState = this.state.currentState;

        if (currentState.phase === Phase.ERROR) {
            return "ERR";
        }

        if (currentState.entry !== "") {
            return currentState.entry;
        }

        if (currentState.acc === null) {
            return "0";
        }

        return this.formatNumber(currentState.acc);
    }

    getDisplayExpr(): string {
        const currentState = this.state.currentState;
       
        if (currentState.phase === Phase.ERROR) {
            return "";
        }

        const accPart = currentState.acc === null ? "" : this.formatNumber(currentState.acc);
        const opPart = currentState.operator ? ` ${this.opSymbol(currentState.operator)} ` : "";
        return (accPart + opPart).trim();
    }

    private opSymbol(op: Operator): string {
        switch (op) {
            case Operator.MULTIPLY:
                return "×";
            case Operator.DIVIDE:
                return "÷";
            case Operator.SUBTRACT:
                return "−";
            case Operator.ADD:
            default:
                return "+";
        }
    }
}

// UI

const INITIAL_CALCULATOR_STATE: CalculatorState = { ...EMPTY_CALCULATOR_STATE };

let calculator: Calculator | null = null;

function isValidOperator(value: string): value is Operator {
    return Object.values(Operator).includes(value as Operator);
}

function initCalculator() {
    const calc = new Calculator(INITIAL_CALCULATOR_STATE);

    const displayEl = document.getElementById("display");
    const exprEl = document.getElementById("expr");

    function render(calculator: Calculator) {
        if (displayEl) displayEl.textContent = calculator.getDisplayValue();
        if (exprEl) exprEl.textContent = calculator.getDisplayExpr();
    }

    calc.watch(render);

    const keys = document.querySelector(".keys");
    if (keys) {
        keys.addEventListener("click", (e) => {
            const target = (e.target as HTMLElement).closest("button");
            if (!target) return;

            const digit = target.getAttribute("data-digit");
            if (digit) return calc.enterDigit(digit);

            const operator = target.getAttribute("data-operator");
            if (operator && isValidOperator(operator)) return calc.enterOperator(operator);

            const action = target.getAttribute("data-action");
            switch (action) {
                case "ac":
                    return calc.reset();
                case "back":
                    return calc.backspace();
                case "sign":
                    return calc.toggleSign();
                case "dot":
                    return calc.enterDot();
                case "eq":
                    return calc.equals();
            }
        });
    }

    // yay keyboard it's fun
    window.addEventListener("keydown", (e) => {
        const key = e.key === "," ? "." : e.key;

        if (key >= "0" && key <= "9") {
            e.preventDefault();
            return calc.enterDigit(key);
        }
        if (key === ".") {
            e.preventDefault();
            return calc.enterDot();
        }
        if (key === "+" || key === "-" || key === "*" || key === "/") {
            e.preventDefault();
            if (isValidOperator(key)) return calc.enterOperator(key);
            return;
        }
        if (key === "Enter" || key === "=") {
            e.preventDefault();
            return calc.equals();
        }
        if (key === "Backspace") {
            e.preventDefault();
            return calc.backspace();
        }
        if (key === "Escape") {
            e.preventDefault();
            return calc.reset();
        }
    });

    return calc;
}

window.addEventListener("load", () => {
    calculator = initCalculator();
});
