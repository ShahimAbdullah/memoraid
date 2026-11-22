"""Retrieve the original OASIS-1 clinical sheet and convert it to the training CSV."""
import csv,hashlib,io,json,urllib.request,zipfile
import xml.etree.ElementTree as E
from pathlib import Path
ROOT=Path(__file__).resolve().parent/'data'
SOURCE='https://bpb-us-e2.wpmucdn.com/sites.wustl.edu/dist/6/4383/files/2024/04/oasis_cross-sectional-5708aa0a98d82080.xlsx'
EXPECTED='e603a8fd45e10acd83371291784bcc2d7d4f183e58fc5fae724b3f62753c54d9'

def main():
 ROOT.mkdir(parents=True,exist_ok=True);path=ROOT/'oasis_cross-sectional.xlsx'
 if path.exists():data=path.read_bytes()
 else:
  request=urllib.request.Request(SOURCE,headers={'User-Agent':'Memoraid-Research/1.0'})
  data=urllib.request.urlopen(request,timeout=30).read(2*1024*1024)
 if hashlib.sha256(data).hexdigest()!=EXPECTED:raise ValueError('Source changed; review the download before training')
 path.write_bytes(data);ns={'m':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
 with zipfile.ZipFile(io.BytesIO(data)) as z:
  shared=[''.join(n.itertext()) for n in E.fromstring(z.read('xl/sharedStrings.xml')).findall('m:si',ns)] if 'xl/sharedStrings.xml' in z.namelist() else []
  rows=[]
  for row in E.fromstring(z.read('xl/worksheets/sheet1.xml')).findall('.//m:sheetData/m:row',ns):
   values={}
   for cell in row.findall('m:c',ns):
    value=cell.find('m:v',ns);text=value.text if value is not None else ''
    if cell.get('t')=='s':text=shared[int(text)]
    elif cell.get('t')=='inlineStr':text=''.join(cell.find('m:is',ns).itertext())
    index=0
    for c in ''.join(c for c in cell.attrib['r'] if c.isalpha()):index=index*26+ord(c)-64
    values[index-1]=text
   if values:rows.append([values.get(i,'') for i in range(max(values)+1)])
 header=rows[0];records=[dict(zip(header,row+['']*(len(header)-len(row)))) for row in rows[1:] if row and row[0]]
 if header!=['ID','M/F','Hand','Age','Educ','SES','MMSE','CDR','eTIV','nWBV','ASF','Delay']:raise ValueError('Unexpected source columns')
 with (ROOT/'oasis_cross-sectional.csv').open('w',newline='',encoding='utf-8') as out:
  writer=csv.DictWriter(out,fieldnames=header);writer.writeheader();writer.writerows(records)
 (ROOT/'oasis-source.json').write_text(json.dumps({'dataset_listing':'https://www.kaggle.com/datasets/jboysen/mri-and-alzheimers','download_source':SOURCE,'official_source':'https://sites.wustl.edu/oasisbrains/home/oasis-1/','sha256':EXPECTED,'note':'Kaggle API returned 404; downloaded the OASIS source spreadsheet directly from the authors and converted to CSV without imputation.'},indent=2),encoding='utf-8')
 print('Verified source and wrote',len(records),'CSV records to',ROOT)
if __name__=='__main__':main()