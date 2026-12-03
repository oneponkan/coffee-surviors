"""All 14 first-to-second job transitions, both sexes, isolated real HTTP/DB."""
import copy
import json
import os
from pathlib import Path
import secrets
import subprocess
import unittest
from urllib.error import HTTPError
from urllib.request import Request,urlopen

ROOT=Path(__file__).resolve().parents[1]

class Promotion(unittest.TestCase):
    def call(self,action,body=None,token=None,method=None):
        request=Request('http://127.0.0.1:8786/api/'+action,data=None if body is None else json.dumps(body).encode(),headers={'Content-Type':'application/json',**({'x-session':token} if token else {})},method=method)
        try:
            with urlopen(request,timeout=30) as response:return response.status,json.load(response)
        except HTTPError as error:return error.code,json.load(error)

    def test_all_fourteen_original_castle_grants_save_relogin_and_enter(self):
        self.assertEqual(os.environ.get('COFFEE_ISOLATED_TEST'),'1')
        gender=os.environ['COFFEE_TEST_GENDER'];self.assertIn(gender,('m','f'))
        fixtures=[f for f in json.loads((ROOT/'var/story-fixtures.json').read_text('utf8')) if f['stage']=='prt_castle' and f['gender']==gender]
        self.assertEqual(len(fixtures),14)
        doc=copy.deepcopy(fixtures[0]['before']);characters=[];inventory=[]
        for slot,fixture in enumerate(fixtures):
            character=json.loads(fixture['before']['characters.v1'])[0];character['slot']=slot;characters.append(character)
            inventory.extend(json.loads(fixture['before']['account.v1'])['inventory'])
        doc['characters.v1']=json.dumps(characters);account=json.loads(doc['account.v1']);account['inventory']=inventory;doc['account.v1']=json.dumps(account)
        login={'name':'promqa'+secrets.token_hex(4),'password':secrets.token_hex(16)}
        status,state=self.call('register',login|{'doc':doc});self.assertEqual(status,200,state)
        for fixture in fixtures:
            with self.subTest(job=fixture['job'],gender=gender):
                token=state['token'];before=next(c for c in json.loads(state['doc']['characters.v1']) if c['id']==fixture['char'])
                status,run=self.call('run',{'stage':'prt_castle','char':fixture['char'],'key':'promotion-'+secrets.token_hex(8),'storyProtocol':1},token);self.assertEqual(status,200,run)
                projected=subprocess.run(['node',str(ROOT/'scripts/test-story-rules.mjs'),'--project'],input=json.dumps({'doc':state['doc'],'char':fixture['char'],'stage':'prt_castle','offers':run['storyOffers'],'promotion':fixture['job']}),text=True,encoding='utf8',capture_output=True,timeout=30)
                self.assertEqual(projected.returncode,0)
                body={'rev':state['rev'],'doc':json.loads(projected.stdout),'run':run['run'],'wid':'promotion-'+secrets.token_hex(12)}
                first=self.call('save',body,token,'PUT');self.assertEqual(first[0],200,first[1]);self.assertEqual(len(first[1]['storyItems']),1)
                self.assertEqual(self.call('save',body,token,'PUT'),first,'Promotion replay must not grant twice')
                self.assertEqual(self.call('logout',{},token)[0],200)
                status,state=self.call('login',login);self.assertEqual(status,200,state)
                after=next(c for c in json.loads(state['doc']['characters.v1']) if c['id']==fixture['char'])
                self.assertEqual(after['job'],fixture['job']);self.assertEqual(after['jobLevel'],1);self.assertEqual(after['jobExp'],0)
                self.assertEqual(after['level'],before['level']);self.assertEqual(after['equipped'],before['equipped']);self.assertEqual(after['talents'],before['talents'])
                self.assertEqual(after['localSecondJob']['base'],before['job']);self.assertIn('prt_castle',after['stagesCleared'])
                status,entered=self.call('run',{'stage':'prontera','char':fixture['char'],'key':'second-entry-'+secrets.token_hex(8)},state['token']);self.assertEqual(status,200,entered)
        print(f'PASS: {gender}, all 14 original castle selections -> reward/save/replay -> logout/login -> second-job stage entry')

if __name__=='__main__':unittest.main(verbosity=2,failfast=True)
