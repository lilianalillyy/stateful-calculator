enum Operator {
    ADD = "+",
    SUBTRACT = "-",
    MULTIPLY = "*",
    DIVIDE = "/"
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
    // This is the entered value in the calculator.
    entry: string;
    // Pending operator of the expression.
    operator: Operator | null;
    phase: Phase | null;
}

const EMPTY_CALCULATOR_STATE: CalculatorState = {
    entry: "",
    operator: null,
    phase: Phase.ENTRY,
}

type CalculatorStateStack = CalculatorState[];

class CalculatorStateMachine implements CalculatorState {
    private stack: CalculatorStateStack

    constructor(initialState: CalculatorState) {
        this.stack = [initialState];
    }

    get currentState(): CalculatorState {
        const state = this.stack.at(-1);

        if (!state) {
            throw new Error("The calculator has no state, this is an internal error.");
        }

        return state
    }

    get entry(): string {
        return this.currentState.entry;
    }

    get operator(): Operator | null {
        return this.currentState.operator;
    }

    get phase(): Phase {
        return this.phase;
    }

    private updateStack(cb: (stack: CalculatorStateStack) => CalculatorStateStack) {
        const newStack = cb(this.stack);

        if (!Array.isArray(newStack)) {
            throw new Error("Stack update was requested but no stack was returned.");
        }

        console.log("updateStack: got new stack", newStack);

        this.stack = newStack;
    }

    push(newState: CalculatorState) {
        this.updateStack((stack) => {
            stack.push(newState);
            return stack;
        });
    }

    update(newStateOrCallback: Partial<CalculatorState> | ((currentState: CalculatorState) => Partial<CalculatorState>)) {
        this.updateStack((stack) => {
            // TODO: check this better
            const currentState = { ...stack.at(-1)! };

            const newState = typeof newStateOrCallback === "function" 
                ? newStateOrCallback(currentState) 
                : newStateOrCallback;

            const nextState: CalculatorState = { ...currentState, ...newState };

            stack.push(nextState);

            return stack;
        })
    }

    /**
     * Rolls back to previous state. Returns `false` is there is no previous state to return to.
     */
    rollback(): boolean {
        if (this.stack.length <= 1) {
            // The state stack must have at least one item.
            return false;
        }

        this.updateStack((stack) => {
            stack.pop();
            return stack;
        })

        return true;
    }

    /**
     * Resets the state of the calculator and reverts it to an initial state.
     */
    reset(initialState?: CalculatorState) {
        initialState = initialState ?? this.stack[0];
        
        // TODO: this case should not happen but if it somehow does due to weird data manipulation we should handle it better.
        if (!initialState) {
            return;
        }

        this.stack = [initialState];
    }
}

class Calculator {
    private state: CalculatorStateMachine;

    constructor(initialState: CalculatorState) {
        // Copy the state to ensure there isn't a dangling reference outside that can 
        // let the user manipulate with the object further.
        this.state = new CalculatorStateMachine({ ...initialState });
    }

    enterDigit(digit: string) {
        this.state.update((state) => {
            let newState: Partial<CalculatorState> = {};

            // Start fresh if the previous calculations are already done.
            if (state.phase == Phase.COMPLETE || state.phase === Phase.ERROR) {
                newState = { ...EMPTY_CALCULATOR_STATE };
            }

            const currentEntry = state.entry;
            let newEntry = "";

            if (currentEntry === "0") {
                // Remove leading zeros. There's no case where we want a zero at the beginning of our entry.
                newEntry = digit;
            } else {
                newEntry = currentEntry + digit;
            }

            state.entry = newEntry;
            return state;
        })
    }

    enterOperator(operator: Operator) {
        this.state.update((state) => {
            // Unlike when we enter digits, we don't have a fallback state when there's an error, as the expression
            // cannot start with an operator.
            if (state.phase === Phase.ERROR) {
                return state;
            }

            // TODO
        });
    }


}

const INITIAL_CALCULATOR_STATE: CalculatorState = {
    entry: "",
    operator: null,
    phase: Phase.ENTRY,
}

let calculator = null;

function initCalculator() {
    const calculator = new Calculator(INITIAL_CALCULATOR_STATE);

    [...document.querySelectorAll(".keys .key")].map((key) => {
        key.addEventListener("click", (e) => {
            const target = e.target as HTMLElement;

            const digit = target.getAttribute("data-digit");

            if (digit) {
                return calculator.enterDigit(digit);
            }

            const operator = target.getAttribute("data-operator");

            if (operator && isValidOperator(operator)) {
                return calculator.enterOperator(operator);
            }

            // TODO: action
        })
    })

    return calculator;
}

function isValidOperator(value: string): value is Operator {
    return Object.values(Operator).includes(value as Operator);
}

window.addEventListener("load", () => {
    calculator = initCalculator();
});