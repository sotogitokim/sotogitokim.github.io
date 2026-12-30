import test from "node:test";
import assert from "node:assert/strict";
import { parseBooking } from "../src/admin/booking-parser.ts";

const ko = `[Everything Donut — 예약 양식]

이름: 테스트
생년월일: 20000229

현재 타투를 받는 데 건강상 문제가 있으십니까?: 있음 (첫 줄
두 번째 줄 (설명))
타투 경험 여부: 없음

희망 예약 날짜
1순위: 2027/01/01

[타투 1]
작업 유형: 제작 도안 (Custom)
작업 위치: 왼쪽 팔
작업 크기: 약 5.5 cm
디자인 설명 및 요청사항: 고양이
색상: 검은색

[타투 2]
작업 유형: 리터치 (Touch-up)
작업 위치: 미정
작업 크기: 미정
디자인 설명 및 요청사항: 없음

기타 요청사항
두 개 같이

[동의 사항]
만 19세 이상 여부: 확인
개인정보 수집 및 이용: 동의
건강정보 수집 및 이용: 동의
작업 사진 촬영 및 활용: 미동의
예약 안내사항: 확인
동의 일자: 2026.12.30
동의서 버전: v1.0`;
const en = `[Everything Donut — Booking form]
Name: Jane
Date of birth: 19950101
Do you have any health concerns about getting a tattoo?: No
Have you had a tattoo before?: Yes
Preferred appointment dates
1st: 2027/01/01

[Tattoo 1]
Tattoo type: Flash
Placement: Left arm
Size: Approx. 4 cm
Design description and requests: A little star

Other requests
None

[Consents]
Age 19 or older: Confirmed
Personal information: Agreed
Health information: Agreed
Tattoo photography and use: Agreed
Booking information reviewed: Confirmed
Consent date: 2026.12.30
Consent form version: v1.0`;
test("Korean multiline form with two tattoos and optional photo refusal", () => {
  const { fields, checks, tattoos, warnings } = parseBooking(
    ko.replaceAll("\n", "\r\n"),
  );
  assert.deepEqual(warnings, []);
  assert.equal(fields.name, "테스트");
  assert.equal(fields.health_status, "true");
  assert.equal(fields.health_detail, "첫 줄\n두 번째 줄 (설명)");
  assert.equal(fields.tattoo_experience, "false");
  assert.equal(fields.consent_date, "2026-12-30");
  assert.equal(checks.photo_consent, false);
  assert.equal(
    fields.customer_request,
    "- 디자인 요청사항 (타투 1)\n고양이\n색상: 검은색\n\n- 추가 요청사항\n두 개 같이",
  );
  assert.deepEqual(tattoos, [
    { style: "제작 도안 (Custom)", body_part: "왼쪽 팔", size_cm: "5.5" },
    { style: "리터치 (Touch-up)", body_part: "", size_cm: "" },
  ]);
  assert.ok(!("date" in fields));
});
test("English labels map to admin choices and preserve original requests", () => {
  const { fields, checks, tattoos, warnings } = parseBooking(en);
  assert.deepEqual(warnings, []);
  assert.equal(fields.health_status, "false");
  assert.equal(fields.tattoo_experience, "true");
  assert.equal(fields.customer_request, "- 디자인 요청사항\nA little star");
  assert.ok(Object.values(checks).every(Boolean));
  assert.deepEqual(tattoos, [
    { style: "피드 도안 (Flash)", body_part: "Left arm", size_cm: "4" },
  ]);
});
test("shortened message keeps consent, missing consent never defaults to yes", () => {
  const short = en.replace(
    /Design description[\s\S]*?\[Consents\]/,
    "[Consents]",
  );
  const result = parseBooking(short);
  assert.equal(result.fields.customer_request, "");
  assert.equal(result.checks.personal_consent, true);
  assert.match(result.warnings.join(""), /축약본/);
  const missing = parseBooking(ko.split("[동의 사항]")[0]);
  assert.ok(Object.values(missing.checks).every((v) => !v));
  assert.equal(missing.fields.consent_date, "");
});
test("rejects unrelated clipboard and invalid birthday", () => {
  assert.throws(() => parseBooking("안녕하세요"));
  assert.throws(() => parseBooking(ko.replace("20000229", "20010229")));
});
