import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:permission_handler/permission_handler.dart';
import 'package:webview_flutter/webview_flutter.dart';
import 'package:webview_flutter_android/webview_flutter_android.dart';
import 'package:url_launcher/url_launcher.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:flutter/services.dart';

const appUrl = String.fromEnvironment(
  'MEMORAID_URL',
  defaultValue: 'http://10.0.2.2:3000',
);
void main() => runApp(const MemoraidApp());

class MemoraidApp extends StatelessWidget {
  const MemoraidApp({super.key});
  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'Memoraid',
    debugShowCheckedModeBanner: false,
    theme: ThemeData(
      colorScheme: ColorScheme.fromSeed(seedColor: const Color(0xff147a6d)),
      useMaterial3: true,
    ),
    home: const AutomaticLaunch(),
  );
}

class AutomaticLaunch extends StatefulWidget {
  const AutomaticLaunch({super.key});
  @override
  State<AutomaticLaunch> createState() => _AutomaticLaunchState();
}

class _AutomaticLaunchState extends State<AutomaticLaunch> {
  String serverUrl = appUrl;
  @override
  void initState() {
    super.initState();
    restoreConnection();
  }

  Future<void> restoreConnection() async {
    try {
      final saved = await const MethodChannel('pk.memoraid/settings')
          .invokeMethod<String>('getLaunchServerUrl', appUrl)
          .timeout(const Duration(seconds: 2));
      final uri = Uri.tryParse(saved ?? appUrl);
      if (mounted &&
          uri != null &&
          uri.host.isNotEmpty &&
          uri.userInfo.isEmpty &&
          ['http', 'https'].contains(uri.scheme) &&
          (kDebugMode || uri.scheme == 'https') &&
          uri.origin != serverUrl) {
        setState(() => serverUrl = uri.origin);
      }
    } catch (_) {
      // Open the built-in demo address even if preferences are unavailable.
    }
  }

  @override
  Widget build(BuildContext context) =>
      CareApp(key: ValueKey(serverUrl), serverUrl: serverUrl);
}

class ConnectionSetup extends StatefulWidget {
  const ConnectionSetup({super.key});
  @override
  State<ConnectionSetup> createState() => _ConnectionSetupState();
}

class _ConnectionSetupState extends State<ConnectionSetup> {
  static const settings = MethodChannel('pk.memoraid/settings');
  final address = TextEditingController(text: appUrl);
  String? validation;
  bool loading = true;
  @override
  void initState() {
    super.initState();
    restore();
  }

  Future<void> restore() async {
    String? saved;
    try {
      saved = await settings.invokeMethod<String>('getServerUrl');
    } on PlatformException {
      // The default demo address is usable if preferences cannot be read.
    }
    if (!mounted) return;
    setState(() {
      address.text = saved ?? appUrl;
      loading = false;
    });
  }

  @override
  void dispose() {
    address.dispose();
    super.dispose();
  }

  Future<void> connect() async {
    final uri = Uri.tryParse(address.text.trim());
    if (uri == null ||
        !['http', 'https'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        (!kDebugMode && uri.scheme != 'https')) {
      setState(
        () => validation = kDebugMode
            ? 'Enter a valid http:// or https:// server address.'
            : 'Enter a valid https:// server address.',
      );
      return;
    }
    final url = uri.origin;
    await settings.invokeMethod<void>('setServerUrl', url);
    if (mounted)
      Navigator.of(context).pushAndRemoveUntil(
        MaterialPageRoute<void>(builder: (_) => CareApp(serverUrl: url)),
        (_) => false,
      );
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(title: const Text('Memoraid')),
    body: Center(
      child: SingleChildScrollView(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.psychology_outlined,
                  size: 80,
                  color: Color(0xff147a6d),
                ),
                const SizedBox(height: 20),
                const Text(
                  'Change connection',
                  style: TextStyle(fontSize: 24, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                const Text(
                  'Enter your Memoraid HTTPS address. Keep the laptop online during the demo.',
                  textAlign: TextAlign.center,
                ),
                const SizedBox(height: 24),
                TextField(
                  controller: address,
                  enabled: !loading,
                  keyboardType: TextInputType.url,
                  autocorrect: false,
                  decoration: InputDecoration(
                    labelText: 'Server address',
                    hintText: 'http://192.168.1.10:3000',
                    errorText: validation,
                  ),
                  onSubmitted: (_) => connect(),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: loading ? null : connect,
                  child: const Text('Connect'),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class CareApp extends StatefulWidget {
  const CareApp({super.key, required this.serverUrl});
  final String serverUrl;
  @override
  State<CareApp> createState() => _CareAppState();
}

class _CareAppState extends State<CareApp> {
  late final WebViewController controller;
  late final String origin;
  int progress = 0;
  String? error;

  @override
  void initState() {
    super.initState();
    origin = Uri.parse(widget.serverUrl).origin;
    controller = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setBackgroundColor(const Color(0xffeef1f0))
      ..addJavaScriptChannel(
        'MemoraidExport',
        onMessageReceived: (message) => exportReport(message.message),
      )
      ..addJavaScriptChannel(
        'MemoraidSpeech',
        onMessageReceived: (message) => handleSpeech(message.message),
      )
      ..addJavaScriptChannel(
        'MemoraidDownload',
        onMessageReceived: (message) => saveDownload(message.message),
      )
      ..addJavaScriptChannel(
        'MemoraidListen',
        onMessageReceived: (_) => listen(),
      )
      ..addJavaScriptChannel(
        'MemoraidSos',
        onMessageReceived: (message) => sendSos(message.message),
      )
      ..addJavaScriptChannel(
        'MemoraidSteps',
        onMessageReceived: (message) => readSteps(message.message == 'ask'),
      )
      ..addJavaScriptChannel(
        'MemoraidWatch',
        onMessageReceived: (message) => watchAlerts(message.message == 'on'),
      )
      ..addJavaScriptChannel(
        'MemoraidReminders',
        onMessageReceived: (message) => handleReminders(message.message),
      )
      ..setNavigationDelegate(
        NavigationDelegate(
          onProgress: (value) {
            if (mounted) setState(() => progress = value);
          },
          onPageStarted: (_) {
            if (mounted) setState(() => error = null);
          },
          onPageFinished: (_) {
            if (mounted) setState(() => progress = 100);
          },
          onWebResourceError: (value) {
            if (value.isForMainFrame == true && mounted)
              setState(
                () => error =
                    'Could not connect to Memoraid. Check your server and internet connection.',
              );
          },
          onNavigationRequest: (request) async {
            final uri = Uri.tryParse(request.url);
            if (uri == null) return NavigationDecision.prevent;
            if (!request.isMainFrame) return NavigationDecision.navigate;
            if (uri.scheme == 'about' ||
                (['http', 'https'].contains(uri.scheme) &&
                    uri.origin == origin))
              return NavigationDecision.navigate;
            if (['tel', 'sms', 'https'].contains(uri.scheme))
              await launchUrl(uri, mode: LaunchMode.externalApplication);
            return NavigationDecision.prevent;
          },
        ),
      );
    speech.setMethodCallHandler((call) async {
      if (call.method == 'done') {
        await controller.runJavaScript(
          'window.__memoraidSpeechDone && window.__memoraidSpeechDone(${jsonEncode(call.arguments)});',
        );
      }
    });
    configure();
  }

  static const speech = MethodChannel('pk.memoraid/speech');
  static const files = MethodChannel('pk.memoraid/files');

  Future<void> handleSpeech(String message) async {
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      if (data['action'] == 'stop') {
        await speech.invokeMethod<void>('stop');
        return;
      }
      await speech.invokeMethod<bool>('speak', {
        'id': '${data['id']}',
        'text': '${data['text']}',
        'rate': (data['rate'] as num?)?.toDouble() ?? 1.0,
      });
    } on PlatformException catch (error) {
      await controller.runJavaScript(
        'window.__memoraidSpeechDone && window.__memoraidSpeechDone(${jsonEncode('${jsonDecode(message)['id']}')});',
      );
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.message ?? 'Read aloud is unavailable.')),
        );
    } catch (_) {}
  }

  static const care = MethodChannel('pk.memoraid/care');

  Future<void> callPage(String function, Object? value) => controller.runJavaScript(
    'window.$function && window.$function(${jsonEncode(value)});',
  );

  /// Caregiver phones keep watching for SOS alerts while the app is closed.
  Future<void> watchAlerts(bool on) async {
    try {
      if (on) {
        await Permission.notification.request();
        if (await Permission.ignoreBatteryOptimizations.isDenied) {
          await Permission.ignoreBatteryOptimizations.request();
        }
      }
      await care.invokeMethod<void>('watch', {'on': on, 'origin': origin});
    } catch (_) {}
  }

  /// Speech to text, for people who prefer to say an answer.
  Future<void> listen() async {
    try {
      final heard = await care.invokeMethod<String>('listen');
      if (heard != null && heard.isNotEmpty) await callPage('__memoraidHeard', heard);
    } on PlatformException catch (error) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text(error.message ?? 'Speaking is not available.')),
        );
    }
  }

  /// Sends the SOS text with the location to the emergency contact.
  Future<void> sendSos(String message) async {
    var sent = false;
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      if (await Permission.sms.request().isGranted) {
        sent = await care.invokeMethod<bool>('sms', {
              'number': '${data['number']}',
              'message': '${data['message']}',
            }) ??
            false;
      }
    } catch (_) {}
    await callPage('__memoraidSmsResult', sent);
  }

  /// Today's steps from the phone's step sensor.
  Future<void> readSteps(bool ask) async {
    Map<String, Object?> result;
    try {
      var status = await Permission.activityRecognition.status;
      if (!status.isGranted && ask) status = await Permission.activityRecognition.request();
      if (!status.isGranted) {
        result = {'error': 'Allow “Physical activity” to count steps.'};
      } else {
        final steps = await care.invokeMethod<int>('steps');
        result = steps == null ? {'error': 'This phone has no step sensor.'} : {'steps': steps};
      }
    } catch (_) {
      result = {'error': 'Steps could not be read.'};
    }
    await callPage('__memoraidSteps', result);
  }

  static const reminders = MethodChannel('pk.memoraid/reminders');

  /// Phone reminders that sound while the app is closed. The web page sends
  /// {action: enable | sync | status | test, payload}; the result goes back
  /// to window.__memoraidReminderStatus.
  Future<void> handleReminders(String message) async {
    Object? status;
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      final action = data['action'];
      if (action == 'enable') {
        await Permission.notification.request();
        if (await Permission.ignoreBatteryOptimizations.isDenied) {
          await Permission.ignoreBatteryOptimizations.request();
        }
        status = await reminders.invokeMethod('status');
        if (status is Map && status['exact'] == false) {
          await reminders.invokeMethod('exactAlarmSettings');
        }
      } else if (action == 'sync') {
        status = await reminders.invokeMethod('sync', jsonEncode(data['payload']));
      } else if (action == 'test') {
        await reminders.invokeMethod('test');
        status = await reminders.invokeMethod('status');
      } else {
        status = await reminders.invokeMethod('status');
      }
    } catch (error) {
      status = {'error': '$error'};
    }
    await controller.runJavaScript(
      'window.__memoraidReminderStatus && window.__memoraidReminderStatus(${jsonEncode(status)});',
    );
  }

  Future<void> saveDownload(String message) async {
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      final saved = await files.invokeMethod<bool>('saveFile', {
        'name': '${data['name']}',
        'mime': '${data['mime']}',
        'data': '${data['data']}',
      });
      if (mounted && saved == true)
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(content: Text('Saved ${data['name']}')),
        );
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('The file could not be saved.')),
        );
    }
  }

  Future<void> configure() async {
    if (!kDebugMode && !widget.serverUrl.startsWith('https://')) {
      setState(() => error = 'Release builds require an HTTPS MEMORAID_URL.');
      return;
    }
    if (controller.platform is AndroidWebViewController) {
      final android = controller.platform as AndroidWebViewController;
      await android.setOnShowFileSelector((params) async {
        final current = await controller.currentUrl();
        if (Uri.tryParse(current ?? '')?.origin != origin ||
            params.mode == FileSelectorMode.save) {
          return <String>[];
        }
        try {
          return await const MethodChannel(
                'pk.memoraid/images',
              ).invokeListMethod<String>(
                params.isCaptureEnabled ? 'captureImage' : 'pickImage',
              ) ??
              <String>[];
        } on PlatformException {
          return <String>[];
        }
      });
      await android.setGeolocationPermissionsPromptCallbacks(
        onShowPrompt: (request) async {
          if (Uri.tryParse(request.origin)?.origin != origin)
            return const GeolocationPermissionsResponse(
              allow: false,
              retain: false,
            );
          final permission = await Permission.locationWhenInUse.request();
          return GeolocationPermissionsResponse(
            allow: permission.isGranted,
            retain: false,
          );
        },
      );
    }
    await controller.loadRequest(Uri.parse(widget.serverUrl));
  }

  Future<void> exportReport(String message) async {
    try {
      final data = jsonDecode(message) as Map<String, dynamic>;
      // The built-in PDF font covers Latin letters only.
      String clean(Object? v) => '$v'.replaceAll(RegExp(r'[^\x20-\x7E]'), ' ');
      List<List<String>> rows(Object? v) => (v as List<dynamic>)
          .map((row) => (row as List<dynamic>).map(clean).toList())
          .toList();
      final tests = rows(data['tests']);
      final doc = pw.Document();
      doc.addPage(
        pw.MultiPage(
          pageFormat: PdfPageFormat.a4,
          build: (_) => [
            pw.Text(
              'MEMORAID - Progress Report',
              style: pw.TextStyle(fontSize: 22, fontWeight: pw.FontWeight.bold),
            ),
            pw.SizedBox(height: 10),
            pw.Text('Patient: ${clean(data['name'])}'),
            pw.Text('Generated: ${clean(data['generated'])}'),
            pw.SizedBox(height: 16),
            pw.Text('${clean(data['period'])} summary'),
            pw.SizedBox(height: 6),
            pw.TableHelper.fromTextArray(headers: ['Item', 'Total'], data: rows(data['summary'])),
            pw.SizedBox(height: 16),
            if (tests.isEmpty)
              pw.Text('No memory test yet.')
            else
              pw.TableHelper.fromTextArray(headers: ['Date', 'Score', 'Level'], data: tests),
            pw.SizedBox(height: 16),
            pw.Text('A screening test, not a diagnosis. Only a doctor can diagnose dementia.'),
          ],
        ),
      );
      final saved = await files.invokeMethod<bool>('saveFile', {
        'name': 'Memoraid-Report.pdf',
        'mime': 'application/pdf',
        'data': base64Encode(await doc.save()),
      });
      if (mounted && saved == true)
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(content: Text('PDF report saved.')),
        );
    } catch (_) {
      if (mounted)
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('Unable to export report. Please try again.'),
          ),
        );
    }
  }

  Future<void> handleBack() async {
    try {
      final handled = await controller.runJavaScriptReturningResult(
        'window.__memoraidBack ? window.__memoraidBack() : false',
      );
      if ('$handled' == 'true') return;
    } catch (_) {}
    await SystemNavigator.pop();
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: false,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) handleBack();
    },
    child: Scaffold(
      backgroundColor: const Color(0xffeef1f0),
    body: SafeArea(
      child: Stack(
        children: [
          WebViewWidget(controller: controller),
          if (progress < 100 && error == null)
            LinearProgressIndicator(value: progress / 100),
          if (error != null)
            ColoredBox(
              color: const Color(0xffeef1f0),
              child: Center(
                child: Padding(
                  padding: const EdgeInsets.all(28),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      const Icon(
                        Icons.psychology_outlined,
                        size: 70,
                        color: Color(0xff147a6d),
                      ),
                      const SizedBox(height: 20),
                      Text(error!, textAlign: TextAlign.center),
                      const SizedBox(height: 20),
                      FilledButton(
                        onPressed: () {
                          setState(() => error = null);
                          configure();
                        },
                        child: const Text('Try again'),
                      ),
                      TextButton(
                        onPressed: () => Navigator.of(context).push(
                          MaterialPageRoute<void>(builder: (_) => const ConnectionSetup()),
                        ),
                        child: const Text('Change connection'),
                      ),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    ),
    ),
  );
}
