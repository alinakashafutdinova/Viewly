import SwiftUI
import WebKit

@main struct ViewlyApp: App {
    var body: some Scene { WindowGroup { ViewlyScreen() } }
}
struct ViewlyScreen: View {
    private let endpoint = Bundle.main.object(forInfoDictionaryKey: "ViewlyOrigin") as? String ?? "https://viewly.invalid"
    var body: some View {
        if let url = URL(string: endpoint), url.scheme == "https", url.host != nil, url.user == nil, url.password == nil {
            ViewlyWeb(origin: url)
        } else {
            Text("Invalid Viewly server address")
        }
    }
}
struct ViewlyWeb: UIViewRepresentable {
    let origin: URL
    func makeCoordinator() -> Coordinator { Coordinator(origin: origin) }
    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        config.limitsNavigationsToAppBoundDomains = true
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.load(URLRequest(url: origin))
        return web
    }
    func updateUIView(_ uiView: WKWebView, context: Context) {}
    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let origin: URL
        init(origin: URL) { self.origin = origin }
        func trusted(_ url: URL) -> Bool {
            url.scheme == "https" && url.host?.lowercased() == origin.host?.lowercased() && (url.port ?? 443) == (origin.port ?? 443) && url.user == nil && url.password == nil
        }
        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { decisionHandler(.cancel); return }
            if trusted(url) { decisionHandler(.allow); return }
            decisionHandler(.cancel)
            if action.navigationType == .linkActivated, url.scheme == "https", url.user == nil, url.password == nil { external(url, webView) }
        }
        func external(_ url: URL, _ web: WKWebView) {
            let alert = UIAlertController(title: "Open external website?", message: url.host, preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Cancel", style: .cancel))
            alert.addAction(UIAlertAction(title: "Open", style: .default) { _ in UIApplication.shared.open(url) })
            web.window?.rootViewController?.present(alert, animated: true)
        }
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url {
                if trusted(url) { webView.load(action.request) }
                else if action.navigationType == .linkActivated, url.scheme == "https", url.user == nil, url.password == nil { external(url, webView) }
            }
            return nil
        }
        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { showRetry(webView, error) }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { showRetry(webView, error) }
        func showRetry(_ web: WKWebView, _ error: Error) {
            if (error as NSError).code == NSURLErrorCancelled { return }
            guard let vc = web.window?.rootViewController, vc.presentedViewController == nil else { return }
            let alert = UIAlertController(title: "Unable to connect", message: "Check the Viewly server address and network connection.", preferredStyle: .alert)
            alert.addAction(UIAlertAction(title: "Retry", style: .default) { _ in web.load(URLRequest(url: self.origin)) })
            alert.addAction(UIAlertAction(title: "Close", style: .cancel))
            vc.present(alert, animated: true)
        }
    }
}
