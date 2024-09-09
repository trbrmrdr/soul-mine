import { Trimesh } from "cannon-es";
import { BufferGeometry, Euler, Line3, Mesh, Object3D, Quaternion, Vector2, Vector3, Vector4 } from "three";
import { ShapeType } from "three-to-cannon";

import { Point } from "../projects/mountains/Mountain/Point";


export function multiplyQuaternions(q1, q2) {
    const x = q1.x * q2.w + q1.y * q2.z - q1.z * q2.y + q1.w * q2.x;
    const y = -q1.x * q2.z + q1.y * q2.w + q1.z * q2.x + q1.w * q2.y;
    const z = q1.x * q2.y - q1.y * q2.x + q1.z * q2.w + q1.w * q2.z;
    const w = -q1.x * q2.x - q1.y * q2.y - q1.z * q2.z + q1.w * q2.w;
    return new Vector4(x, y, z, w);
}


function translateMesh(mesh, dpos: Vector3) {
    // if (id != 0) return;
    // @ts-ignore
    const array = mesh.geometry.attributes.position.array;
    // console.log(array[0], array[1], array[2])

    // mesh.position.add(new Vector3(0, 0, dZ));

    // mesh.matrix.makeTranslation(0, 0, dZ)
    // mesh.matrixAutoUpdate = false;
    // mesh.updateMatrix()


    array.forEach((el, id) => {
        // if (id < 10)
        // 	console.log(id, id % 3)
        const id_stack = id % 3;
        if (id_stack == 0) {
            array[id] += dpos.x;
        }
        else if (id_stack == 1) {
            array[id] += dpos.y;
        }
        else if (id_stack == 2) {
            array[id] += dpos.z;
        }
    })
    //@ts-ignore
    mesh.geometry.attributes.position.needsUpdate = true;
    // console.log(array[0], array[1], array[2])
}
function getVertices(geometry: BufferGeometry) {
    const position = geometry.attributes.position;
    const vertices = new Float32Array(position.count * 3);

    for (let i = 0; i < position.count; i++) {
        vertices[i * 3] = position.getX(i);
        vertices[i * 3 + 1] = position.getY(i);
        vertices[i * 3 + 2] = position.getZ(i);
    }

    return vertices;
}
function getTrimeshParameters(geometry: BufferGeometry) {
    const vertices = getVertices(geometry);
    if (!vertices.length) return null;
    const indices = new Uint32Array(vertices.length);

    for (let i = 0; i < vertices.length; i++) {
        indices[i] = i;
    }

    return {
        type: ShapeType.MESH,
        params: {
            vertices,
            indices
        }
    };
}

function createTrimesh(params) {
    const {
        vertices,
        indices
    } = params;
    const shape = new Trimesh(vertices, indices);
    return shape;
}




const _v1 = new Vector3()
const _v2 = new Vector3();
const _q1 = new Quaternion();

function convertObjectToCannon(_mesh: Object3D | Mesh, object: Object3D/* geometry: BufferGeometry */) {
    var mesh = _mesh as Mesh;
    //@ts-ignore
    var geometry = object.geometry.clone() as BufferGeometry;
    mesh.updateMatrixWorld();
    mesh.matrixWorld.decompose(_v1, _q1, _v2);
    geometry = geometry.scale(_v2.x, _v2.y, _v2.z);

    geometry = geometry.applyMatrix4(mesh.matrix)

    const shapeParameters = getTrimeshParameters(geometry);
    const {
        type,
        params,
        // @ts-ignore
        offset,
        // @ts-ignore
        orientation
    } = shapeParameters;
    let shape = createTrimesh(params);


    const result = {
        shape,
        offset,
        orientation
    };
    // const result = threeToCannon(wall.collider, { type: ShapeType.MESH });
    return result;
}


function EulerToVector(euler: Euler) {
    return new Vector3(euler.x, euler.y, euler.z);
}

function uniq<T>(a: Array<T>) {
    var seen = {};
    return a.filter(function (item) {
        // @ts-ignore
        return seen.hasOwnProperty(item) ? false : (seen[item] = true);
    });
}



function generateUVCoordinates(vertices, surfacePoints, textureWidth = 1, textureHeight = 1) {
    /*    // Определяем границы по X и Y на поверхности.
       let minX = Number.MAX_VALUE;
       let minY = Number.MAX_VALUE;
       let maxX = Number.MIN_VALUE;
       let maxY = Number.MIN_VALUE;
       for (let i = 0; i < surfacePoints.length; i++) {
           const surfacePoint = surfacePoints[i];
           minX = Math.min(minX, surfacePoint.x);
           minY = Math.min(minY, surfacePoint.y);
           maxX = Math.max(maxX, surfacePoint.x);
           maxY = Math.max(maxY, surfacePoint.y);
       }
   
       // Находим координаты углов текстурной карты.
       const texCoords = [];
       for (let i = 0; i < vertices.length; i++) {
           const vertex = vertices[i];
           const u = (vertex.x - minX) / (maxX - minX);
           const v = (vertex.y - minY) / (maxY - minY);
           texCoords.push({ u: u, v: v });
       } */

    // Вычисляем UV-координаты для каждой точки поверхности.
    const uvCoords = [];
    for (let i = 0; i < surfacePoints.length; i++) {
        const surfacePoint = surfacePoints[i];

        // Находим барицентрические координаты текущей точки на четырехугольнике.
        const barycentric = getBarycentricCoordinates(vertices, surfacePoint);

        // Вычисляем UV-координаты для текущей точки.
        const u = barycentric.uv[0].u * barycentric.weights[0] + barycentric.uv[1].u * barycentric.weights[1] +
            barycentric.uv[2].u * barycentric.weights[2] + barycentric.uv[3].u * barycentric.weights[3];
        const v = barycentric.uv[0].v * barycentric.weights[0] + barycentric.uv[1].v * barycentric.weights[1] +
            barycentric.uv[2].v * barycentric.weights[2] + barycentric.uv[3].v * barycentric.weights[3];

        uvCoords.push({ u: u, v: v });
    }

    return uvCoords;
}


function getBarycentricCoordinates(vertices, point) {
    // Находим барицентрические координаты точки на четырехугольнике.
    const p0 = vertices[0], p1 = vertices[1], p2 = vertices[2], p3 = vertices[3];
    const alpha = ((p1.y - p3.y) * (point.x - p3.x) + (p3.x - p1.x) * (point.y - p3.y)) /
        ((p1.y - p3.y) * (p0.x - p3.x) + (p3.x - p1.x) * (p0.y - p3.y));
    const beta = ((p3.y - p0.y) * (point.x - p3.x) + (p0.x - p3.x) * (point.y - p3.y)) /
        ((p1.y - p3.y) * (p0.x - p3.x) + (p3.x - p1.x) * (p0.y - p3.y));
    const gamma = 1.0 - alpha - beta;
    const delta = ((p0.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p0.y - p3.y)) /
        ((p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y));
    const epsilon = ((p1.x - p3.x) * (p0.y - p3.y) - (p0.x - p3.x) * (p1.y - p3.y)) /
        ((p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y));

    const uv0 = { u: 0, v: 0 };
    const uv1 = { u: 1, v: 0 };
    const uv2 = { u: 0, v: 1 };
    const uv3 = { u: 1, v: 1 };

    // В зависимости от того, в какой треугольник попала точка, возвращаем соответствующие координаты.
    if (delta >= 0 && epsilon >= 0) {
        return {
            uv: [uv0, uv1, uv2, uv3],
            weights: [alpha, beta, gamma, 0]
        };
    } else if (delta >= 0 && epsilon < 0) {
        return {
            uv: [uv0, uv1, uv3, uv2],
            weights: [alpha, beta, 0, gamma]
        };
    } else if (delta < 0 && epsilon >= 0) {
        return {
            uv: [uv0, uv3, uv2, uv1],
            weights: [alpha, 0, beta, gamma]
        };
    } else {
        return {
            uv: [uv0, uv2, uv1, uv3],
            weights: [0, alpha, beta, gamma]
        };
    }
}


export function calcGradient(pointsUV: Point[], pointSp: Vector3) {
    const ret = recalcUIMap(pointsUV, [pointSp]);
    return new Vector2(ret[0], ret[1]);
}


export function recalcUIMap(pointsUV: Point[], pointSpl: Vector3[], border: boolean = false, cPoint: boolean = false) {
    var uvRet = [];
    if (border) {

        const pLength = pointSpl.length;

        var length = 0;
        var tmpLength = 0;

        pointSpl.forEach((pos, i) => {
            const from = pos;
            const to = pointSpl[i + 1];

            if (i >= pLength - 1) return;

            length += to.distanceTo(from)
        });




        pointSpl.forEach((pos, i) => {
            const from = pos;
            const to = pointSpl[i + 1];

            // if (cPoint)
            //     if (i == 0/*  || i >= pLength - 1 */) return;
            // if (i == 1 || i >= pLength - 2) return;

            if (i == 0 || i >= pLength - 1) return;

            tmpLength += to.distanceTo(from);
            const percent = tmpLength / length;
            uvRet.push(percent, 1);
        })

        if (cPoint) {
            const dh = .0;
            uvRet = [
                0.0, 0,

                // 0, dh,
                ...uvRet,
                1., 1,

                // 0.5, 0,
            ]
        } else {
            const dh = .0;
            uvRet = [
                0., dh,
                0., dh,
                ...uvRet,
                1., dh
            ]
        }
        // uvRet.push(1, 0);

        return uvRet;
    }

    const lt = pointsUV[0].position;
    const rt = pointsUV[1].position;
    const lb = pointsUV[2].position;
    const rb = pointsUV[3].position;

    const ret = generateUVCoordinates([lt, rb, lb, rt], pointSpl)
    ret.forEach((uv, i) => {

        uvRet.push(uv.u, uv.v)
    });
    // console.log(ret);

    return uvRet;
}



export function alignPos(point: Vector2, from: Vector2, to: Vector2, d_translate) {
    const { distance, position, prpP } = pointLineDistanceAndPosition(point, from, to);
    if (position === 'left') {
        return point;
    }
    const directionB = prpP.clone().sub(point).normalize();
    const extendedVectorB = prpP.clone().add(directionB.multiplyScalar(d_translate));

    return extendedVectorB
}


function pointLineDistanceAndPosition(pointC: Vector2, lineStart: Vector2, lineEnd: Vector2, log = false) {
    const vectorAB = new Vector2().copy(lineEnd).sub(lineStart);
    const vectorAC = new Vector2().copy(pointC).sub(lineStart);


    const crossProduct = vectorAB.clone().cross(vectorAC);

    // Вычисляем проекцию вектора AC на вектор AB
    const projection = vectorAB.clone().normalize().multiplyScalar(vectorAC.dot(vectorAB) / vectorAB.length());

    // Находим точку пересечения, добавляя проекцию к точке A
    var prpP = lineStart.clone().add(projection);

    var distance = prpP.distanceTo(pointC);

    var position = "";
    if (crossProduct > 0) {
        position = "left"; // Точка C находится слева от луча AB
    } else if (crossProduct < 0) {
        position = "right"; // Точка C находится справа от луча AB
    } else {
        position = "on"; // Точка C лежит на луче AB
        prpP = pointC.clone();

    }

    // // var distance = 0;
    // if (log) {
    //     //     console.log("_______")
    //     //     console.log(pointC, lineStart, lineEnd)
    //     console.log(distance, position)
    // }

    return { distance, position, prpP };
}


function findPointBelowA(A: Vector3, B: Vector3, C: Vector3) {
    // Находим угол наклона линии BC
    let angleBC = Math.atan2(C.y - B.y, C.x - B.x);

    // Находим расстояние между точками B и C
    let distanceBC = Math.sqrt(Math.pow(C.x - B.x, 2) + Math.pow(C.y - B.y, 2));

    // Находим координаты точки, в которую нужно продолжить линию CB
    let newX = A.x + distanceBC * Math.cos(angleBC);
    let newY = A.y + distanceBC * Math.sin(angleBC);

    return new Vector3(newX, newY);
}



// Функция для определения ориентации точек p, q и r
// Возвращает:
// 0 - если p, q и r коллинеарны
// 1 - если направление отрезка pq к отрезку pr по часовой стрелке
// 2 - если направление отрезка pq к отрезку pr против часовой стрелки
function orientation(p: Vector3, q: Vector3, r: Vector3) {
    let val = (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
    if (val === 0) return 0;  // Коллинеарные
    return (val > 0) ? 1 : 2; // 1 - по часовой стрелке, 2 - против часовой стрелке
}

// Функция для проверки пересечения лучей AB и AC
function raysIntersect(A: Vector3, B: Vector3, C: Vector3) {
    // Определяем ориентации для всех трёх пар точек
    let o1 = orientation(A, B, C);
    let o2 = orientation(A, C, B);

    // Если точки AC и B находятся по разные стороны от прямой AB и точки AB и C находятся по разные стороны от прямой AC,
    // то лучи AB и AC пересекаются
    if (o1 !== o2) return true;

    return false;
}



export {
    convertObjectToCannon, EulerToVector, uniq, translateMesh,
    getBarycentricCoordinates, generateUVCoordinates, pointLineDistanceAndPosition,
    findPointBelowA,
    raysIntersect
};