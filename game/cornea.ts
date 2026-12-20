import type { MeshStandardMaterial, Vector2 } from 'three'

// 左右眼共用材质，分别以本侧眼窝为原点。坐标单位毫米，随蒙皮矩阵旋转。
// 横轴朝角色左侧，纵轴向下。uv.y 是该列上睑至下睑的比例。
const vary = `
varying vec2 lensPt, aperture;
varying vec3 gazeRight, gazeDown;
varying float laterality;
`
const lensVertex = `
#include <defaultnormal_vertex>
laterality=sign(position.x);
aperture=uv;
lensPt=vec2(laterality*32.42-position.x*1000.,1605.02-position.y*1000.);
mat3 localFrame=normalMatrix;
#ifdef USE_SKINNING
  localFrame=localFrame*mat3(skinMatrix);
#endif
gazeRight=normalize(localFrame*vec3(-1.,0.,0.));
gazeDown=normalize(localFrame*vec3(0.,-1.,0.));
`

// 虹膜色素按半径分成领圈、基质、外环。以像素足迹衰减细纹，使远处眨眼也不会亮灭跳动。
const lensColor = `
vec3 toEye=normalize(vViewPosition);
vec3 straight=normalize(cross(gazeDown,gazeRight));
vec2 angle=vec2(dot(toEye,gazeRight),dot(toEye,gazeDown));
float facing=clamp(dot(toEye,straight),0.,1.);
float aa=clamp(.69*length(fwidth(lensPt)),.052,6.);
float fine=1.-smoothstep(.32,1.24,aa);
vec2 turn=gazeAim*.169+vec2(.814*laterality,.43);
vec2 lensOffset=lensPt-turn;
vec2 pupilPt=lensOffset-1.07*angle;
// 虹膜位于折射面之后，转动时在视轴方向产生少量压缩。
pupilPt+=turn*(.0019*dot(pupilPt,turn));
vec2 ringXY=pupilPt/vec2(6.41,6.15);
float radius=length(ringXY);
float feather=aa*.152;
float iris=1.-smoothstep(.91-feather,1.054+feather,radius);
float pupil=1.-smoothstep(.386-feather,.431+feather,radius);
float th=atan(ringXY.y,ringXY.x+.00001);
float stria=sin(th*21.+2.*sin(th*8.)+radius*5.)
            +.58*cos(th*58.+3.*sin(th*9.)-3.5*radius)
            +.37*sin(th*123.+3.*sin(th*4.)+radius*4.3);
float weave=.91+.09*cos(13.*th+radius*3.)+fine*.105*stria;
float collar=exp(-pow(abs((radius-.545)*14.+.38*stria*fine),2.));
float limbus=smoothstep(.787,.974,radius);
float sky=smoothstep(-.66,.698,ringXY.y);
float bottom=.66+.423*sky+.11*dot(ringXY,vec2(.48,.52));
float topShade=smoothstep(.053,.564,aperture.y-closure*.91);
float bed=(1.-smoothstep(.838,.997,aperture.y));
float inner=smoothstep(.0,.24,aperture.x);
float outer=1.-smoothstep(.68,.987,aperture.x);
float tissue=mix(.32,1.,inner*outer)*mix(.134,.823,topShade)*mix(.52,.99,bed);
vec3 white=mix(vec3(.354,.132,.116),vec3(.348,.302,.286),inner*outer)*tissue;
vec3 irisBrown=vec3(.134,.077,.042)*weave*bottom+vec3(.042,.017,.008)*collar;
irisBrown=mix(irisBrown,vec3(.022,.011,.011),limbus)*(.35+.717*topShade);
vec3 walnut=mix(irisBrown,vec3(.0053,.0035,.0041),pupil);
float tear=smoothstep(.873,1.0,aperture.y)*.67+.87*(1.-smoothstep(.01,.104,aperture.x));
diffuseColor.rgb=mix(mix(white,walnut,iris),vec3(.184,.068,.054),min(.81,tear));
`

// 角膜前表面的反光与虹膜分离。高光位置随视角和角膜曲率改变，近睑缘多一层泪液反射。
const reflection = `
vec3 axis=normalize(straight+gazeRight*(turn.x/13.2)+gazeDown*(turn.y/13.2));
vec3 curve=normalize(axis+.108*(gazeRight*lensOffset.x+gazeDown*lensOffset.y));
vec3 h=normalize(toEye+normalize(vec3(-.49,.33,1.0)));
vec3 h2=normalize(toEye+normalize(vec3(.79,.48,.54)));
vec3 mirror=reflect(-toEye,curve);
vec2 plane=vec2(dot(curve-h,gazeRight),dot(curve-h,gazeDown));
plane=plane*.225+.775*(lensOffset/7.8+vec2(.168,.126)-.099*angle);
float spread=max(.0,aa*.096);
// 天光在角膜上形成短弧，旁边留一小段暗缝与较弱的天空倒影。
plane.y+=plane.x*(.079+plane.x*.41);
vec2 spot=vec2(.072,.042)+spread;
float pin=exp(-dot(plane/spot,plane/spot))*.00284/(spot.x*spot.y);
vec2 edge=vec2(.081,.025)+spread;
vec2 satellite=(plane+vec2(.147,-.007))/edge;
pin+=.00059*exp(-dot(satellite,satellite))/(edge.x*edge.y);
pin+=.048*exp(-43.*dot(plane,plane))*fine;
float blueDot=exp(-210.*dot(curve-h2,curve-h2));
float skylight=smoothstep(.11,.77,mirror.y)*(.67+.33*cos(mirror.x*5.9+mirror.y*1.8));
float water=exp(-pow(abs((aperture.y-.929)/(.016+.014*aa)),2.));
float edgeSpark=water*inner*outer*max(0.,.35+.38*cos(lensPt.x*.72)+.22*cos(lensPt.x*2.18));
float visibility=smoothstep(.023,.146,aperture.y-closure*.77)*mix(.61,1.,facing);
vec3 glint=pin*vec3(1.15,1.09,1.13)+.083*blueDot*vec3(.68,.81,1.);
glint+=skylight*vec3(.041,.053,.074)*(.17+.83*iris);
glint+=edgeSpark*vec3(.34,.27,.215);
vec3 diffuseEye=reflectedLight.directDiffuse+reflectedLight.indirectDiffuse+diffuseColor.rgb*.19;
outgoingLight=diffuseEye+glint*visibility*(1.-smoothstep(.55,.996,closure));
#include <opaque_fragment>
`

export function finishCornea(mat: MeshStandardMaterial, look: Vector2, blink: { value: number }) {
  mat.customProgramCacheKey = () => 'cornea-15'
  mat.roughness = 0.43
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.gazeAim = { value: look }
    shader.uniforms.closure = blink
    shader.vertexShader = vary + shader.vertexShader.replace('#include <defaultnormal_vertex>', lensVertex)
    shader.fragmentShader =
      vary +
      'uniform vec2 gazeAim;uniform float closure;\n' +
      shader.fragmentShader
        .replace('#include <color_fragment>', lensColor)
        .replace('#include <opaque_fragment>', reflection)
  }
}

// 每根睫毛是一条有弧度的小带。边缘由像素覆盖决定，避免只剩一个像素时发生断点。
export function finishLashes(mat: MeshStandardMaterial) {
  mat.customProgramCacheKey = () => 'eyelash-15'
  mat.transparent = true
  mat.depthWrite = false
  mat.forceSinglePass = true
  mat.roughness = 0.83
  mat.onBeforeCompile = (shader) => {
    const fields = 'varying vec2 cilia;\n'
    shader.vertexShader =
      fields + shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n cilia=uv;')
    shader.fragmentShader =
      fields +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      float lower=step(.5,cilia.x);
      float width=abs(fract(2.*cilia.x)-.50)*2.48;
      float opacity=exp(-width*width*3.14)*(1.-smoothstep(.41,1.,cilia.y));
      diffuseColor.a=opacity*mix(.95,.698,lower);
      outgoingLight=mix(outgoingLight,diffuseColor.rgb,.63);
      #include <opaque_fragment>`
      )
  }
}
