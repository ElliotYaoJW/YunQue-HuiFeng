"""保留顶点位置，压缩蒙皮权重与颜色，限制法线和纹理坐标的浮点尾数。"""
import json
import struct
from pathlib import Path

import numpy as np


def packed_glb(source: Path, destination: Path):
    raw = source.read_bytes()
    size = struct.unpack_from('<I',raw,12)[0]
    doc = json.loads(raw[20:20+size])
    bin_chunk = memoryview(raw)[28+size:]
    streams = {}
    for m in doc['meshes']:
        for p in m['primitives']:
            for tag, index in p['attributes'].items():
                a = doc['accessors'][index]
                if tag in ('NORMAL','TEXCOORD_0') and a['componentType']==5126:
                    # 小于半个数值刻度的精度对实机显示没有贡献。清除尾数可让字节列差分更有效。
                    # 此处只处理基础法线和 UV，位置、姿态差值和绑定矩阵保持原值。
                    idx=a['bufferView']
                    view=doc['bufferViews'][idx]
                    assert 'byteStride' not in view and not a.get('byteOffset',0)
                    w=3 if tag=='NORMAL' else 2
                    unit=32768 if w==3 else 524288
                    src=np.frombuffer(bin_chunk,dtype='<f4',count=a['count']*w,
                                      offset=view.get('byteOffset',0)).reshape((-1,w))
                    aligned=np.rint(src*unit)/unit
                    assert np.max(np.abs(src-aligned))<=.5/unit
                    if w==3:
                        assert np.max(np.abs(np.linalg.norm(aligned,axis=1)-1)) < .0001
                    streams[idx]=aligned.astype('<f4').tobytes()
                    for key,op in [('min',np.min),('max',np.max)]:
                        if key in a:
                            a[key]=op(aligned,axis=0).tolist()
                    continue
                if a['componentType']!=5126 or tag not in ('WEIGHTS_0','COLOR_0'):
                    continue
                idx=a['bufferView']
                view=doc['bufferViews'][idx]
                assert 'byteStride' not in view
                assert not a.get('byteOffset',0)
                width=int(a['type'][-1])
                data=np.frombuffer(bin_chunk,dtype='<f4',count=a['count']*width,
                                   offset=view.get('byteOffset',0)).reshape((-1,width))
                if tag=='WEIGHTS_0':
                    assert width==4
                    out=np.rint(np.clip(data,0,1)*255).astype('i4')
                    maximum=out.argmax(axis=1)
                    out[np.arange(out.shape[0]),maximum]+=255-out.sum(axis=1)
                    assert np.all(out>=0) and np.all(out<=255)
                    streams[idx]=out.astype('u1').tobytes()
                    a['componentType']=5121
                else:
                    if width==3:
                        data=np.column_stack((data,np.ones(data.shape[0])))
                    streams[idx]=np.rint(np.clip(data,0,1)*65535).astype('<u2').tobytes()
                    a['componentType']=5123
                    a['type']='VEC4'
                a['normalized']=True
    binary=bytearray()
    for idx,view in enumerate(doc['bufferViews']):
        pos=view.get('byteOffset',0)
        segment=streams.get(idx,bin_chunk[pos:pos+view['byteLength']])
        view['byteOffset']=len(binary)
        view['byteLength']=len(segment)
        binary.extend(segment)
        binary.extend(b'\x00'*(-len(binary)%4))
    doc['buffers'][0]['byteLength']=len(binary)
    blob=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode('utf8')
    blob+=b' '*(-len(blob)%4)
    dest=destination.with_suffix('.work')
    dest.write_bytes(struct.pack('<4sIII4s',b'glTF',2,28+len(blob)+len(binary),len(blob),b'JSON')
                     +blob+struct.pack('<I4s',len(binary),b'BIN\x00')+binary)
    dest.replace(destination)
    source.unlink()

