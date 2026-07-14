import { InterplanetRoutePlan } from "../InterplanetRoutePlan";
import {
    RouteMorphController,
    RouteMorphSettings,
    RouteMorphSnapshot,
} from "./RouteMorphController";

export type RouteEditSnapshot = {
    enabled: boolean;
    returning: boolean;
    hasDesired: boolean;
    lastUpdateChangedGeometry: boolean;
    revision: number;
    readonly morph: RouteMorphSnapshot;
};

/**
 * Lifecycle-owner режима E. Планирование desired route остаётся снаружи: этот
 * класс отвечает только за begin/preview/commit/cancel и плавное применение.
 */
export class RouteEditController {
    readonly morph: RouteMorphController;
    readonly snapshot: RouteEditSnapshot;

    constructor(settings: Partial<RouteMorphSettings> = {}, maxControlPoints = 32) {
        this.morph = new RouteMorphController(settings, maxControlPoints);
        this.snapshot = {
            enabled: false,
            returning: false,
            hasDesired: false,
            lastUpdateChangedGeometry: false,
            revision: 0,
            morph: this.morph.snapshot,
        };
    }

    applySettings(settings: Partial<RouteMorphSettings>) {
        this.morph.applySettings(settings);
        return this;
    }

    reset(route: InterplanetRoutePlan) {
        this.morph.resetFrom(route);
        this.snapshot.enabled = false;
        this.snapshot.returning = false;
        this.snapshot.hasDesired = false;
        this.snapshot.lastUpdateChangedGeometry = false;
        this.snapshot.revision += 1;
        return this;
    }

    begin(route: InterplanetRoutePlan) {
        this.morph.resetFrom(route);
        this.snapshot.enabled = true;
        this.snapshot.returning = false;
        this.snapshot.hasDesired = false;
        this.snapshot.lastUpdateChangedGeometry = false;
        this.snapshot.revision += 1;
        return this;
    }

    setDesired(route: InterplanetRoutePlan) {
        if (!this.snapshot.enabled) return false;
        const accepted = this.morph.setDesiredFrom(route);
        this.snapshot.hasDesired = accepted;
        if (accepted) this.snapshot.revision += 1;
        return accepted;
    }

    setDesiredControlPoints(
        values: ArrayLike<number>,
        pointCount: number,
        semanticSource: InterplanetRoutePlan,
    ) {
        if (!this.snapshot.enabled) return false;
        const accepted = this.morph.setDesiredControlPoints(values, pointCount, semanticSource);
        this.snapshot.hasDesired = accepted;
        if (accepted) this.snapshot.revision += 1;
        return accepted;
    }

    /** Фиксирует уже видимый working route без дополнительного скачка. */
    commit() {
        this.morph.acceptWorking();
        this.snapshot.enabled = false;
        this.snapshot.returning = false;
        this.snapshot.hasDesired = false;
        this.snapshot.revision += 1;
        return this;
    }

    /** Cancel тоже плавный: desired возвращается к committed active data. */
    cancel() {
        this.morph.revertDesiredToActive();
        this.snapshot.enabled = false;
        this.snapshot.returning = true;
        this.snapshot.hasDesired = false;
        this.snapshot.revision += 1;
        return this;
    }

    update(
        delta: number,
        routeDistance: number,
        protectedDistance: number,
        productionRoute: InterplanetRoutePlan,
    ) {
        if (!this.morph.snapshot.initialized) this.morph.resetFrom(productionRoute);
        const shouldUpdate = this.snapshot.enabled || this.snapshot.returning || this.morph.snapshot.dirty;
        const changed = shouldUpdate
            ? this.morph.update(delta, routeDistance, protectedDistance, productionRoute)
            : false;
        this.snapshot.lastUpdateChangedGeometry = changed;
        if (this.snapshot.returning && this.morph.snapshot.settled) {
            this.snapshot.returning = false;
            this.morph.acceptWorking();
            this.snapshot.revision += 1;
        }
        return changed;
    }
}
