from pathlib import Path
import json,wave
import numpy as np
from scipy.signal import butter,sosfilt
root=Path('public');(root/'audio').mkdir(exist_ok=True)
books=[
 {'id':'garden','title':'A Garden Through the Seasons','subtitle':'A gentle story about noticing the world around us.','author':'Original Memoraid short book','chapters':[
 {'title':'The Open Gate','paragraphs':[
 'Every morning, Mina opened the small green gate behind her house. The garden was not large. There was a lemon tree, a wooden bench, and a narrow path between pots of flowers. Yet something was different each time she entered.',
 'One morning she noticed a leaf holding a single drop of water. The drop caught the light and seemed to contain the whole sky. Mina stood still for a moment. There was no need to hurry past a small thing simply because it was small.',
 'Her neighbor Sami waved from the fence. He had brought a little pot of mint. They found a place for it beside the bench, where its scent would greet anyone who sat down. Mina pressed the soil gently around the roots. Together they watered it, then listened to the sparrows in the lemon tree.' ]},
 {'title':'A Place to Sit','paragraphs':[
 'By summer, the mint had spread into a soft green cushion. Mina sometimes took a book into the garden, and sometimes she took nothing at all. She liked to watch the shadows move across the path.',
 'Sami repaired the old bench one afternoon. He sanded the rough corner and tightened a loose screw. When he finished, Mina brought two cups of tea. They sat without speaking for a while. A butterfly landed on a yellow flower and folded its wings.',
 'A garden, Mina thought, was a place where both work and rest belonged. The flowers did not ask anyone to be busy all the time. Even the bees disappeared when evening arrived. She placed her book beside her and enjoyed the warm cup in her hands.' ]},
 {'title':'The Seeds We Keep','paragraphs':[
 'When autumn came, Mina collected a few seeds in paper envelopes. On each envelope she wrote the name of the flower and the color she remembered. She kept the envelopes in a small tin near the kitchen window.',
 'Winter brought quiet mornings. There were fewer flowers, but the lemon tree stayed green. Mina still opened the gate. She noticed the shape of a bare branch, the sound of rain on the bench, and the small brave shoots beside the wall.',
 'One day Sami asked what she liked best about the garden. Mina smiled. It was not one flower or one season. It was the chance to return, to notice something familiar, and to discover something new. When spring arrived, they planted the saved seeds together.' ]}]},
 {'id':'teashop','title':'The Little Teashop','subtitle':'Kind conversations and small moments in a village.','author':'Original Memoraid short book','chapters':[
 {'title':'A Window by the Street','paragraphs':[
 'At the corner of a quiet street stood a teashop with three tables and a blue door. Its owner, Noor, opened the window each morning before she put the kettle on. From the window she could see a bicycle leaning against a wall and a tree that gave generous shade.',
 'Noor kept different cups on a shelf. Some had flowers, some had stripes, and one was plain white with a comfortable handle. Customers often chose the same cup each time. Noor remembered that a familiar cup could make a new day feel welcoming.',
 'When the kettle began to sing, she arranged a small plate of biscuits. The first visitor was a postman with tired feet and a cheerful story about a kitten following him along the road. Noor listened, and the day began with a laugh.' ]},
 {'title':'The Rainy Afternoon','paragraphs':[
 'One afternoon rain arrived before anyone expected it. People gathered under the teashop awning, shaking water from their umbrellas. Noor moved the chairs so everyone could sit together.',
 'A young student showed the postman a drawing of the tree outside. A retired carpenter described the chair he was making for his granddaughter. Someone began humming an old tune. Soon two other people were humming along, each remembering a slightly different version.',
 'There was no grand occasion and no special plan. There was simply a warm room while the rain fell. When the sky cleared, the visitors thanked Noor and stepped outside. For a few minutes, the pavement reflected the blue door like a small, shining mirror.' ]},
 {'title':'A Cup for Tomorrow','paragraphs':[
 'Before closing the shop, Noor washed each cup and set it carefully on the shelf. She swept the floor, folded the clean cloths, and placed a little vase of fresh leaves on the table by the window.',
 'Sometimes she wrote down one pleasant thing from the day. On the rainy afternoon she wrote: People who did not know each other shared a song. On another day she wrote: The postman found the kitten a home.',
 'Noor did not expect every day to be easy. But she knew that a gentle welcome, a patient ear, and a place to pause could matter. She turned off the light and closed the blue door. Tomorrow, she would open the window and put the kettle on again.' ]}]},
 {'id':'quiet','title':'Quiet Pages','subtitle':'Short poems and reflections to read at your own pace.','author':'Original Memoraid short book','chapters':[
 {'title':'Morning Light','paragraphs':[
 'Morning lays a ribbon of light across the floor. A cup waits on the table. Somewhere outside, a bird repeats a simple song. The day does not arrive all at once; it comes in small invitations.',
 'Notice one color. Notice one sound. Feel the chair supporting you. There is no page to finish and no answer to find. You may simply read a line, let it rest, and begin again when you wish.',
 'The sunlight moves, slowly and quietly. It does not measure what we have achieved. It touches the table, the open book, and the place where we are sitting.' ]},
 {'title':'Beside the Water','paragraphs':[
 'A small wave reaches the shore and returns. Another follows, neither early nor late. Smooth stones wait beneath the clear edge of the water, and a reed bends when the breeze passes.',
 'Think of a place you have enjoyed: a familiar street, a doorway, a patch of shade, or a room with a favorite view. There is no need to remember every detail. One pleasant detail is enough for a moment.',
 'The water keeps moving. A cloud passes across its surface, making a shadow that soon disappears. Along the bank, the reeds lift their heads again.' ]},
 {'title':'Evening Windows','paragraphs':[
 'As evening gathers, windows become little squares of warmth. A spoon rests beside a bowl. A book is closed with a ribbon between its pages. The ordinary objects of the day become quiet companions.',
 'Perhaps there was a conversation worth keeping. Perhaps there was a meal you enjoyed, a song you recognized, or a comfortable moment of rest. Small good things do not need to compete with one another.',
 'The next page can wait. For now, the ribbon holds your place. Beyond the window, the sky changes color, and the day makes room for a peaceful evening.' ]}]}]
tracks=[{'id':'piano','title':'Quiet Piano','description':'Slow, soft notes in a warm repeating melody.','src':'/audio/quiet-piano.wav'},{'id':'waves','title':'Ocean and Chimes','description':'Gentle wave-like sounds with light chimes.','src':'/audio/ocean-chimes.wav'},{'id':'evening','title':'Evening Harmony','description':'Long, softly blended instrumental chords.','src':'/audio/evening-harmony.wav'}]
for b in books:b['minutes']=max(1,round(sum(len(p.split()) for c in b['chapters'] for p in c['paragraphs'])/160))
(root/'wellness-content.js').write_text('window.MemoraidWellness='+json.dumps({'books':books,'tracks':tracks},ensure_ascii=True,separators=(',',':'))+';\n',encoding='utf-8')
sr=22050;duration=72;length=sr*duration;rng=np.random.default_rng(42)
def note(midi,seconds,timbre='piano'):
 t=np.arange(int(seconds*sr))/sr;f=440*2**((midi-69)/12)
 if timbre=='piano':signal=sum(np.sin(2*np.pi*f*k*t)*np.exp(-t*(0.65+0.22*k))/k**1.6 for k in [1,2,3,4]);env=np.minimum(t/.025,1)*np.minimum((seconds-t)/.2,1)
 else:signal=np.sin(2*np.pi*f*t+0.015*np.sin(2*np.pi*4*t))+.18*np.sin(2*np.pi*2*f*t);env=np.sin(np.pi*np.minimum(t/seconds,1))**2
 return signal*env
signals={key:np.zeros(length) for key in ['piano','waves','evening']}
melody=[60,64,67,72,69,67,64,62,60,64,67,69]
for i,start in enumerate(np.arange(0,duration,3)):
 n=note(melody[i%len(melody)],5);at=int(start*sr);end=min(length,at+len(n));signals['piano'][at:end]+=n[:end-at]*.35
for i,start in enumerate(range(0,duration,9)):
 chord=[[48,55,60,64],[45,52,57,60],[41,48,53,57],[43,50,55,59]][i%4]
 for midi in chord:
  n=note(midi,11,'pad');at=start*sr;end=min(length,at+len(n));signals['evening'][at:end]+=n[:end-at]*.2
noise=sosfilt(butter(2,[100,1300],btype='bandpass',fs=sr,output='sos'),rng.normal(size=length));t=np.arange(length)/sr;signals['waves']=noise*(.14+.09*np.sin(2*np.pi*t/9))
for i,start in enumerate(range(4,duration,8)):
 n=note([72,76,79,74,81][i%5],6);at=start*sr;end=min(length,at+len(n));signals['waves'][at:end]+=n[:end-at]*.11
filenames={'piano':'quiet-piano.wav','waves':'ocean-chimes.wav','evening':'evening-harmony.wav'}
for key,signal in signals.items():
 signal[:sr]*=np.linspace(0,1,sr);signal[-sr:]*=np.linspace(1,0,sr);signal=signal/max(np.max(np.abs(signal)),.001)*.52
 with wave.open(str(root/'audio'/filenames[key]),'wb') as f:f.setnchannels(1);f.setsampwidth(2);f.setframerate(sr);f.writeframes((signal*32767).astype('<i2').tobytes())
print('Created 3 original short books and 3 playable instrumental audio tracks.')
