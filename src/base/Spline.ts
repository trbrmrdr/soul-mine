import { Curve, Vector2, Vector3 } from 'three';
// import { CatmullRom } from '../../../libs/three.js/src/extras/core/Interpolations.js';
import { CatmullRom } from 'three/src/extras/core/Interpolations';
import { convertObjectToCannon } from '../helper/GeometryMath.js';

import { CatmullRomCurve3 } from './../../../libs/three.js/src/extras/curves/CatmullRomCurve3';
// import { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3';
// import { Curve } from './../../../libs/three.js/src/extras/core/Curve';


class CubicPoly {

    c0 = 0
    c1 = 0
    c2 = 0
    c3 = 0;

    /*
     * Compute coefficients for a cubic polynomial
     *   p(s) = c0 + c1*s + c2*s^2 + c3*s^3
     * such that
     *   p(0) = x0, p(1) = x1
     *  and
     *   p'(0) = t0, p'(1) = t1.
     */
    init(x0, x1, t0, t1) {

        this.c0 = x0;
        this.c1 = t0;
        this.c2 = - 3 * x0 + 3 * x1 - 2 * t0 - t1;
        this.c3 = 2 * x0 - 2 * x1 + t0 + t1;

    }



    initCatmullRom(x0, x1, x2, x3, tension) {

        this.init(x1, x2, tension * (x2 - x0), tension * (x3 - x1));

    }

    initNonuniformCatmullRom(x0, x1, x2, x3, dt0, dt1, dt2) {

        // compute tangents when parameterized in [t1,t2]
        var t1 = (x1 - x0) / dt0 - (x2 - x0) / (dt0 + dt1) + (x2 - x1) / dt1;
        var t2 = (x2 - x1) / dt1 - (x3 - x1) / (dt1 + dt2) + (x3 - x2) / dt2;

        // rescale tangents for parametrization in [0,1]
        t1 *= dt1;
        t2 *= dt1;

        this.init(x1, x2, t1, t2);

    }

    calc(t) {

        const t2 = t * t;
        const t3 = t2 * t;
        return this.c0 + this.c1 * t + this.c2 * t2 + this.c3 * t3;

    }


}
const tmp = /*@__PURE__*/ new Vector3();
const px = /*@__PURE__*/ new CubicPoly();
const py = /*@__PURE__*/ new CubicPoly();
const pz = /*@__PURE__*/ new CubicPoly();

export type PushParam = {
    onlyAnim?: boolean | undefined
    onlyPos?: boolean | undefined
}
type TmpAnimStruct = {
    point: Vector3,
    id: number,

    smooth: boolean,
}

class Spline extends Curve<Vector3> {

    points: Vector3[]
    points_smooth: boolean[] = []
    isSplineCurve = true;
    closed = false;

    spline: CatmullRomCurve3

    constructor(points = [], circle = false) {
        super();

        this.spline = new CatmullRomCurve3(points, circle,
            'centripetal'
            // 'catmullrom'
            // 'chordal'
            , 0.0)


        this.closed = circle;
        //@ts-ignore
        this.type = 'SplineCurve';
        this.points = points;
    }


    pointEx: TmpAnimStruct[] = []
    pushEx(point: Vector3, smooth: boolean = true, id: number) {
        this.pointEx.push(
            {
                point: point,
                id: id,
                smooth: smooth
            }
        );
        // this.points.push(point)
        // this.points_smooth.push(smooth);
    }


    push(point: Vector3, smooth: boolean = true) {
        // if (smooth == false)
        //     this.points.push(this.points[this.points.length - 1])
        this.points.push(point)
        this.points_smooth.push(smooth);
    }

    fnCbMultiply = null
    getPoints2(divisions?: number, fnCbMultiply = null): Vector3[] {
        this.fnCbMultiply = fnCbMultiply;
        return this.getPoints(divisions);
    }

    override getPoints(divisions?: number): Vector3[] {
        if (this.pointEx.length > 0) {
            this.points = [];
            this.points_smooth = [];
            this.pointEx.sort((a, b) => { return a.id - b.id }).
                forEach(point => {
                    this.points.push(point.point)
                    this.points_smooth.push(point.smooth);
                })
        }
        if (divisions == 5) {
            if (this.closed)
                return [...this.points, this.points[0]];
            return this.points;
        }

        const points = [];
        for (let d = 0; d <= divisions; d++) {
            // points.push(this.getPoint(d / divisions));
            var point = this.getPointExt(d / divisions);
            if (this.fnCbMultiply != null) {
                point = this.fnCbMultiply(point);
            }
            points.push(point);
        }
        return points;

        return super.getPoints(divisions);



        if (!this.closed) return super.getPoints(divisions);
        const lastPoint = this.points[0].clone();
        this.points.push(lastPoint);

        const ret = super.getPoints(divisions);
        this.points.splice(this.points.length - 2, 1);
        return ret;
    }

    log(intPoint) {
        const points = this.points;
        console.log(
            intPoint === 0 ? points.length - 1 : intPoint - 1,
            intPoint,
            intPoint > points.length - 2 ? intPoint + 1 - points.length : intPoint + 1,
            intPoint > points.length - 3 ? intPoint + 2 - points.length : intPoint + 2
        )
    }
    getPointExt(t, optionalTarget = new Vector3()) {
        const point = optionalTarget;

        const points = this.points;
        const l = points.length;

        const p = (l - (this.closed ? 0 : 1)) * t;
        let intPoint = Math.floor(p);
        let weight = p - intPoint;

        if (this.closed) {

            intPoint += intPoint > 0 ? 0 : (Math.floor(Math.abs(intPoint) / l) + 1) * l;

        } else if (weight === 0 && intPoint === l - 1) {

            intPoint = l - 2;
            weight = 1;

        }

        let p0, p3; // 4 points (p1 & p2 defined below)

        if (this.closed || intPoint > 0) {

            p0 = points[(intPoint - 1) % l];

        } else {

            // extrapolate first point
            tmp.subVectors(points[0], points[1]).add(points[0]);
            p0 = tmp;

        }

        const ip1 = intPoint % l;
        const ip2 = (intPoint + 1) % l;
        const p1 = points[ip1];
        const p2 = points[ip2];

        if (this.closed || intPoint + 2 < l) {

            p3 = points[(intPoint + 2) % l];

        } else {

            // extrapolate last point
            tmp.subVectors(points[l - 1], points[l - 2]).add(points[l - 1]);
            p3 = tmp;

        }
        if (this.points_smooth) {
            if (this.points_smooth[ip1] == false) {
                p0 = p1.clone();
                //p3 = p1.clone();
            }
            if (this.points_smooth[ip2] == false) {
                // p0 = p2.clone();
                p3 = p2.clone();
            }
        }
        if (!p0) {
            console.log("p0 == null")
        }

        if (this.spline.curveType === 'centripetal' || this.spline.curveType === 'chordal') {

            // init Centripetal / Chordal Catmull-Rom
            const pow = this.spline.curveType === 'chordal' ? 0.5 : 0.25;
            let dt0 = Math.pow(p0.distanceToSquared(p1), pow);
            let dt1 = Math.pow(p1.distanceToSquared(p2), pow);
            let dt2 = Math.pow(p2.distanceToSquared(p3), pow);

            // safety check for repeated points
            if (dt1 < 1e-4) dt1 = 1.0;
            if (dt0 < 1e-4) dt0 = dt1;
            if (dt2 < 1e-4) dt2 = dt1;

            px.initNonuniformCatmullRom(p0.x, p1.x, p2.x, p3.x, dt0, dt1, dt2);
            py.initNonuniformCatmullRom(p0.y, p1.y, p2.y, p3.y, dt0, dt1, dt2);
            pz.initNonuniformCatmullRom(p0.z, p1.z, p2.z, p3.z, dt0, dt1, dt2);

        } else if (this.spline.curveType === 'catmullrom') {

            px.initCatmullRom(p0.x, p1.x, p2.x, p3.x, this.spline.tension);
            py.initCatmullRom(p0.y, p1.y, p2.y, p3.y, this.spline.tension);
            pz.initCatmullRom(p0.z, p1.z, p2.z, p3.z, this.spline.tension);

        }

        point.set(
            px.calc(weight),
            py.calc(weight),
            pz.calc(weight)
        );

        return point;
    }

    getPoint(t, optionalTarget = new Vector3()) {

        // return this.getPointExt(t, optionalTarget);
        return this.spline.getPoint(t, optionalTarget);


        console.log("test")
        var retV3 = this.spline.getPoint(t);

        const point = optionalTarget;
        point.copy(retV3);
        // point.set(retV3.x, retV3.y);
        return point;
        /* 
                const points = this.points;
                const p = (points.length - 1) * t;
        
                const intPoint = Math.floor(p);
                const weight = p - intPoint;
        
                if (this.closed) {
                    const p0 = points[intPoint === 0 ? points.length - 1 : intPoint - 1];
                    const p1 = points[intPoint];
                    const p2 = points[intPoint > points.length - 2 ? intPoint + 1 - points.length : intPoint + 1];
                    const p3 = points[intPoint > points.length - 3 ? intPoint + 2 - points.length : intPoint + 2];
                    this.log(intPoint);
                    try {
                        point.set(
                            CatmullRom(weight, p0.x, p1.x, p2.x, p3.x),
                            CatmullRom(weight, p0.y, p1.y, p2.y, p3.y)
                        );
                    } catch (ex) {
                        console.log(ex);
                    }
                } else {
                    const p0 = points[intPoint === 0 ? intPoint : intPoint - 1];
                    const p1 = points[intPoint];
                    const p2 = points[intPoint > points.length - 2 ? points.length - 1 : intPoint + 1];
                    const p3 = points[intPoint > points.length - 3 ? points.length - 1 : intPoint + 2];
        
                    point.set(
                        CatmullRom(weight, p0.x, p1.x, p2.x, p3.x),
                        CatmullRom(weight, p0.y, p1.y, p2.y, p3.y)
                    );
                }
        
                return point;
         */
    }

    copy(source) {

        super.copy(source);

        this.points = [];

        for (let i = 0, l = source.points.length; i < l; i++) {

            const point = source.points[i];

            this.points.push(point.clone());

        }

        return this;

    }

    toJSON() {

        const data = super.toJSON();

        //@ts-ignore
        data.points = [];

        for (let i = 0, l = this.points.length; i < l; i++) {

            const point = this.points[i];
            //@ts-ignore
            data.points.push(point.toArray());

        }

        return data;

    }

    fromJSON(json) {

        super.fromJSON(json);

        this.points = [];

        for (let i = 0, l = json.points.length; i < l; i++) {

            const point = json.points[i];
            this.points.push(new Vector3().fromArray(point));

        }

        return this;

    }

}

export { Spline };
