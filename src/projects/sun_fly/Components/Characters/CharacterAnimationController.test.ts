import {
    CharacterAnimationActionState,
    CharacterAnimationController,
    CharacterAnimationTarget,
} from "./CharacterAnimationController";
import { shouldLoopCharacterAnimationClip } from "./CharacterProfile";
import { WhaleProfile } from "./Whale/WhaleProfile";
import { HeroMotionAnimationState } from "../Hero/HeroMotionTypes";

type ActionCall = {
    name: string;
    fade: number;
    reset: boolean;
    loop: boolean;
};

class AnimationTargetStub implements CharacterAnimationTarget {
    readonly calls: ActionCall[] = [];
    private _state: CharacterAnimationActionState | null = null;

    setAction(name: string, fade = 0.35, reset = false, loop = true) {
        this.calls.push({ name, fade, reset, loop });
        this._state = {
            name,
            time: 0,
            duration: 1,
            loop,
            timeScale: 1,
        };
    }

    setActionTimeScale(scale: number) {
        if (this._state) this._state.timeScale = scale;
    }

    getActionState() {
        return this._state;
    }

    getActionDuration() {
        return 1;
    }

    finishCurrent() {
        if (this._state) this._state.time = this._state.duration;
    }
}

function assert(condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}

function lastCall(target: AnimationTargetStub) {
    return target.calls[target.calls.length - 1];
}

function state(patch: Partial<HeroMotionAnimationState> = {}): HeroMotionAnimationState {
    return {
        speedState: "idle",
        grounded: false,
        flying: false,
        canFly: true,
        takingOff: false,
        airImpulse: false,
        rising: false,
        diving: false,
        braking: false,
        movingForward: false,
        movingBackward: false,
        strafeLeft: false,
        strafeRight: false,
        turnLeft: false,
        turnRight: false,
        landed: false,
        leftGround: false,
        moving: false,
        boosting: false,
        fastIntent: false,
        hasMoveInput: false,
        landingCommand: false,
        startedMoving: false,
        stoppedMoving: false,
        releasedMove: false,
        motionSpeed: 0,
        horizontalSpeed: 0,
        verticalSpeed: 0,
        heightAboveSurface: 1,
        idleSpeed: 0,
        speed01: 0,
        airTime: 1,
        landingPredicted: false,
        landingBlocked: false,
        landingPredictSource: "",
        landingBlockReason: "",
        timeToLanding: Infinity,
        timeToIdleSpeed: 0,
        timeToMotionStart: 0,
        ...patch,
    };
}

const IDLE = state();
const SWIM = state({
    speedState: "fly",
    flying: true,
    moving: true,
    movingForward: true,
    hasMoveInput: true,
    motionSpeed: 0.2,
    horizontalSpeed: 0.2,
    speed01: 0.3,
});
const TURN_LEFT = state({
    ...SWIM,
    turnLeft: true,
});
const TURN_RIGHT = state({
    ...SWIM,
    turnRight: true,
});

function finishAndUpdate(
    controller: CharacterAnimationController,
    target: AnimationTargetStub,
    nextState: HeroMotionAnimationState,
) {
    target.finishCurrent();
    controller.update(nextState, 1 / 60);
}

function testWhaleSwimAndTurnSequence() {
    const target = new AnimationTargetStub();
    const controller = new CharacterAnimationController(WhaleProfile.animations, target);

    controller.update(IDLE, 0);
    assert(lastCall(target)?.name === "idle1", "Whale must begin in idle");
    assert(lastCall(target)?.loop === true, "Idle must loop");

    controller.update(SWIM, 1 / 60);
    assert(lastCall(target)?.name === "swim_start", "Movement must enter through Swim Start");
    assert(lastCall(target)?.loop === false, "Swim Start must be one-shot");
    finishAndUpdate(controller, target, SWIM);
    assert(lastCall(target)?.name === "swim1", "Swim Start must finish in a Swim loop");
    assert(lastCall(target)?.loop === true, "Swim clip must loop");

    controller.update(TURN_LEFT, 1 / 60);
    assert(lastCall(target)?.name === "turn_L_start", "Left input must play Turn L Start");
    assert(lastCall(target)?.loop === false, "Turn L Start must be one-shot");
    finishAndUpdate(controller, target, TURN_LEFT);
    assert(lastCall(target)?.name === "turn_L_swim1", "Turn L Start must finish in Turn L Swim");
    assert(lastCall(target)?.loop === true, "Turn L Swim must loop");

    controller.update(SWIM, 1 / 60);
    assert(lastCall(target)?.name === "turn_L_end", "Released left input must play Turn L End");
    finishAndUpdate(controller, target, SWIM);
    assert(lastCall(target)?.name === "swim1", "Turn L End must return to Swim");

    controller.update(IDLE, 1 / 60);
    assert(lastCall(target)?.name === "swim_end", "Stopping must play Swim End");
    assert(lastCall(target)?.loop === false, "Swim End must be one-shot");
    finishAndUpdate(controller, target, IDLE);
    assert(lastCall(target)?.name === "idle1", "Swim End must return to Idle");
}

function testWhaleDirectionChangeSequence() {
    const target = new AnimationTargetStub();
    const controller = new CharacterAnimationController(WhaleProfile.animations, target);

    controller.update(IDLE, 0);
    controller.update(SWIM, 1 / 60);
    finishAndUpdate(controller, target, SWIM);
    controller.update(TURN_LEFT, 1 / 60);
    finishAndUpdate(controller, target, TURN_LEFT);
    assert(lastCall(target)?.name === "turn_L_swim1", "Left turn setup failed");

    controller.update(TURN_RIGHT, 1 / 60);
    assert(lastCall(target)?.name === "turn_L_end", "L → R must first close the left turn");
    finishAndUpdate(controller, target, TURN_RIGHT);
    assert(lastCall(target)?.name === "turn_R_start", "L → R must then enter the right turn");
    finishAndUpdate(controller, target, TURN_RIGHT);
    assert(lastCall(target)?.name === "turn_R_swim1", "L → R must finish in Turn R Swim");
}

function testWhaleCanStopFromTurn() {
    const target = new AnimationTargetStub();
    const controller = new CharacterAnimationController(WhaleProfile.animations, target);

    controller.update(IDLE, 0);
    controller.update(SWIM, 1 / 60);
    finishAndUpdate(controller, target, SWIM);
    controller.update(TURN_LEFT, 1 / 60);
    finishAndUpdate(controller, target, TURN_LEFT);

    controller.update(IDLE, 1 / 60);
    assert(lastCall(target)?.name === "turn_L_end", "Turn stop must first close the turn");
    finishAndUpdate(controller, target, IDLE);
    assert(lastCall(target)?.name === "swim_end", "Turn stop must then close swimming");
    finishAndUpdate(controller, target, IDLE);
    assert(lastCall(target)?.name === "idle1", "Turn stop must finish in Idle");
}

function testWhaleStartCanExtendIntoTurn() {
    const target = new AnimationTargetStub();
    const controller = new CharacterAnimationController(WhaleProfile.animations, target);

    controller.update(IDLE, 0);
    controller.update(SWIM, 1 / 60);
    const callsBeforeTurn = target.calls.length;
    controller.update(TURN_LEFT, 1 / 60);
    assert(
        target.calls.length === callsBeforeTurn
            && lastCall(target)?.name === "swim_start",
        "Side input during Swim Start must extend the sequence without restarting it",
    );
    finishAndUpdate(controller, target, TURN_LEFT);
    assert(lastCall(target)?.name === "turn_L_start", "Extended start must enter Turn L Start");
    finishAndUpdate(controller, target, TURN_LEFT);
    assert(lastCall(target)?.name === "turn_L_swim1", "Extended start must finish in Turn L Swim");
}

function testPreviewLoopDefaults() {
    const profile = WhaleProfile.animations;
    assert(!shouldLoopCharacterAnimationClip(profile, "swim_start"), "Swim Start preview must not loop");
    assert(!shouldLoopCharacterAnimationClip(profile, "swim_end"), "Swim End preview must not loop");
    assert(!shouldLoopCharacterAnimationClip(profile, "turn_L_start"), "Turn Start preview must not loop");
    assert(!shouldLoopCharacterAnimationClip(profile, "turn_R_end"), "Turn End preview must not loop");
    assert(shouldLoopCharacterAnimationClip(profile, "swim1"), "Swim preview must loop");
    assert(shouldLoopCharacterAnimationClip(profile, "turn_L_swim1"), "Turn Swim preview must loop");
    assert(!shouldLoopCharacterAnimationClip(profile, "leap1"), "One-shot Leap preview must not loop");
}

testWhaleSwimAndTurnSequence();
testWhaleDirectionChangeSequence();
testWhaleCanStopFromTurn();
testWhaleStartCanExtendIntoTurn();
testPreviewLoopDefaults();

console.log("CharacterAnimationController tests passed");
