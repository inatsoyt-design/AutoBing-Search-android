# Auto Bing Search – bản Android

Ứng dụng gồm 2 phần trên màn hình: **bảng điều khiển** (trên) và **trình duyệt Bing** (dưới).
Toàn bộ logic (chủ đề, gõ sai dấu/phím, cuộn, nghỉ, tiến độ) nằm trong `app/src/main/assets/panel.js`,
vỏ Android (`MainActivity.kt`) chỉ nối hai khung lại với nhau.

## Cách 1 – Build APK bằng GitHub (không cần cài gì)
1. Tạo repository mới trên GitHub (riêng tư cũng được) và đẩy toàn bộ thư mục này lên.
2. Vào tab **Actions** → workflow **Build APK** chạy tự động (hoặc bấm *Run workflow*).
3. Chạy xong (~3-5 phút), mở lần chạy đó → phần **Artifacts** → tải `AutoBingSearch-apk` → giải nén ra `app-debug.apk`.
4. Chép file về điện thoại, mở lên và cài. Android sẽ hỏi cho phép "cài ứng dụng từ nguồn không xác định".

## Cách 2 – Build trên máy bằng Android Studio
Mở thư mục này bằng Android Studio → *Build > Build APK(s)*.
Hoặc dòng lệnh (cần JDK 17 + Android SDK): `./gradlew assembleDebug`
→ file ở `app/build/outputs/apk/debug/app-debug.apk`.

## Dùng app
1. Mở app: Bing chiếm toàn màn hình. Bảng điều khiển hiện ở giữa; bấm mũi tên ▾ trên đầu bảng để thu gọn, rồi **đăng nhập tài khoản Microsoft** ngay trên trang Bing.
2. Chọn số lượt, tốc độ gõ, **mức gõ sai** (Tắt / Ít / Vừa / Nhiều), có thể thêm chủ đề riêng.
3. Bấm **Bắt đầu**. Bảng tự thu thành **viên thuốc nhỏ** (hiện số lượt, nút ■ để dừng) — kéo thả để đưa đi chỗ khác, chạm vào để mở lại bảng đầy đủ. Màn hình được giữ sáng khi chạy.
4. Nút − / + trên đầu để chỉnh cỡ giao diện.
5. **Đổi tài khoản:** mục *Tài khoản* trong bảng — đăng nhập acc rồi bấm **Lưu** (tối đa 3 acc), bấm **Chuyển** để đổi nhanh,
   hoặc bật **Tự chuyển acc** để app chạy xong acc này tự sang acc kế và lặp lại.

## Phát hành rộng rãi (APK ký chính thức / Google Play)
Bản `app-debug.apk` đủ để cài thủ công. Để phát hành chính thức:
- Tạo keystore của riêng bạn và build bản *release* đã ký (Android Studio: *Build > Generate Signed Bundle / APK*).
- Google Play yêu cầu file `.aab` (chọn *Android App Bundle*), chính sách quyền riêng tư, và có thể từ chối app tự động hoá
  tìm kiếm để lấy điểm thưởng. Nếu chia sẻ ngoài Play, nên gửi kèm file APK đã ký.
- Tự động hoá tìm kiếm để lấy điểm Microsoft Rewards trái điều khoản của Microsoft; người dùng có thể bị khoá tài khoản.

## Đổi tên, biểu tượng, mã gói
- Tên app: `app/src/main/res/values/strings.xml`
- Biểu tượng: `app/src/main/res/drawable/ic_launcher.xml`
- Mã gói (`com.autobing.search`): `app/build.gradle.kts` và `AndroidManifest.xml`, thư mục `java/com/autobing/search`


## Cập nhật tự động trong app

1. Repo **public** `AutoBing-Search-android` vừa chứa code vừa là nơi phát hành bản cập nhật.
2. Mỗi lần ra bản mới: tăng `versionCode`/`versionName` trong `app/build.gradle.kts`, build APK, rồi vào repo
   `AutoBing-Search-android` > Releases > tạo release `v1.2` và đính kèm APK (đặt tên `AutoBingSearch.apk`).
3. Sửa file `version.json` ở nhánh `main` của repo `AutoBing-Search-android`:
   `{"versionCode": 3, "versionName": "1.2", "url": "https://github.com/inatsoyt-design/AutoBing-Search-android/releases/download/v1.2/AutoBingSearch.apk", "note": "Nội dung thay đổi"}`
4. Máy đã cài app sẽ tự báo "Có bản cập nhật" khi mở (hoặc bấm "Kiểm tra cập nhật" ở cuối bảng).

Lưu ý: APK phải luôn ký bằng `app/autobing.keystore` (đã cấu hình sẵn) thì mới cài đè được.
Máy cần bật "Cài ứng dụng không rõ nguồn gốc" cho app một lần.
