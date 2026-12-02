package app.viewly.mobile;
import android.app.*;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import android.content.*;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends ComponentActivity {
 private WebView web;
 private ValueCallback<Uri[]> chooser;
 private final Uri origin=Uri.parse(BuildConfig.SERVER_ORIGIN);
 private boolean ru;
 private String tr(String r,String e){return ru?r:e;}
 private int port(Uri u){return u.getPort()!=-1?u.getPort():"https".equals(u.getScheme())?443:80;}
 private boolean trusted(Uri u){return u!=null&&u.getUserInfo()==null&&origin.getScheme().equals(u.getScheme())&&origin.getHost().equalsIgnoreCase(u.getHost()==null?"":u.getHost())&&port(origin)==port(u);}
 private void external(Uri u){
  if(u==null||!"https".equals(u.getScheme())||u.getHost()==null||u.getUserInfo()!=null)return;
  new AlertDialog.Builder(this).setTitle(tr("Открыть в браузере?","Open in browser?")).setMessage(u.getHost()).setNegativeButton(android.R.string.cancel,null).setPositiveButton(android.R.string.ok,(d,w)->{try{startActivity(new Intent(Intent.ACTION_VIEW,u));}catch(ActivityNotFoundException e){Toast.makeText(this,tr("Браузер недоступен","Browser unavailable"),Toast.LENGTH_SHORT).show();}}).show();
 }
 @Override public void onCreate(Bundle b){
  super.onCreate(b);ru=Locale.getDefault().getLanguage().equals("ru");
  getWindow().setStatusBarColor(Color.rgb(40,33,57));getWindow().setNavigationBarColor(Color.rgb(40,33,57));
  LinearLayout root=new LinearLayout(this);root.setOrientation(LinearLayout.VERTICAL);root.setBackgroundColor(Color.rgb(247,246,243));
  root.setOnApplyWindowInsetsListener((v,insets)->{if(android.os.Build.VERSION.SDK_INT>=35){android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());v.setPadding(bars.left,bars.top,bars.right,bars.bottom);}return insets;});
  web=new WebView(this);web.setBackgroundColor(Color.rgb(247,246,243));root.addView(web,new LinearLayout.LayoutParams(-1,0,1));setContentView(root);
  WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);s.setAllowFileAccess(false);s.setAllowContentAccess(true);s.setAllowFileAccessFromFileURLs(false);s.setAllowUniversalAccessFromFileURLs(false);s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);s.setSupportMultipleWindows(false);s.setJavaScriptCanOpenWindowsAutomatically(false);s.setSafeBrowsingEnabled(true);
  CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
  web.setWebViewClient(new WebViewClient(){
   @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){if(trusted(r.getUrl()))return false;if(r.isForMainFrame()&&r.hasGesture())external(r.getUrl());return true;}
   @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest r){Uri u=r.getUrl();if(("http".equals(u.getScheme())||"https".equals(u.getScheme()))&&!trusted(u))return new WebResourceResponse("text/plain","utf-8",new java.io.ByteArrayInputStream(new byte[0]));return null;}
   @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError e){if(r.isForMainFrame()&&!isFinishing())new AlertDialog.Builder(MainActivity.this).setTitle(tr("Нет подключения","Unable to connect")).setMessage(tr("Проверьте, запущен ли сервер Viewly.","Check that the Viewly server is running.")).setPositiveButton(tr("Повторить","Retry"),(d,w)->web.loadUrl(BuildConfig.SERVER_ORIGIN)).setNegativeButton(tr("Закрыть","Close"),(d,w)->finish()).show();}
  });
  web.setWebChromeClient(new WebChromeClient(){
   @Override public void onPermissionRequest(PermissionRequest r){r.deny();}
   @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params){
    if(!trusted(Uri.parse(view.getUrl()==null?"":view.getUrl()))){cb.onReceiveValue(null);return true;}
    if(chooser!=null)chooser.onReceiveValue(null);chooser=cb;
    Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT);i.addCategory(Intent.CATEGORY_OPENABLE);i.setType("*/*");i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,params.getMode()==FileChooserParams.MODE_OPEN_MULTIPLE);
    String[] types=params.getAcceptTypes();ArrayList<String> mime=new ArrayList<>();for(String t:types){if(t!=null&&t.contains("/"))mime.add(t);}
    if(!mime.isEmpty())i.putExtra(Intent.EXTRA_MIME_TYPES,mime.toArray(new String[0]));
    try{startActivityForResult(i,42);}catch(ActivityNotFoundException e){chooser.onReceiveValue(null);chooser=null;}return true;
   }
  });
  web.setDownloadListener((url,ua,disposition,mime,length)->{Toast.makeText(this,tr("Для скачивания оригиналов откройте Viewly в браузере.","Open Viewly in a browser to download originals."),Toast.LENGTH_LONG).show();});
  getOnBackPressedDispatcher().addCallback(this,new OnBackPressedCallback(true){@Override public void handleOnBackPressed(){if(web.canGoBack())web.goBack();else {setEnabled(false);getOnBackPressedDispatcher().onBackPressed();}}});
  if(b==null||web.restoreState(b)==null)web.loadUrl(BuildConfig.SERVER_ORIGIN);
 }
 @Override protected void onActivityResult(int request,int result,Intent data){
  super.onActivityResult(request,result,data);if(request!=42||chooser==null)return;
  ArrayList<Uri> uris=new ArrayList<>();if(result==RESULT_OK&&data!=null){if(data.getClipData()!=null){for(int i=0;i<Math.min(24,data.getClipData().getItemCount());i++){Uri u=data.getClipData().getItemAt(i).getUri();if(u!=null&&"content".equals(u.getScheme()))uris.add(u);}}else if(data.getData()!=null&&"content".equals(data.getData().getScheme()))uris.add(data.getData());}
  chooser.onReceiveValue(uris.isEmpty()?null:uris.toArray(new Uri[0]));chooser=null;
 }
 @Override protected void onSaveInstanceState(Bundle b){web.saveState(b);super.onSaveInstanceState(b);}

 @Override protected void onDestroy(){if(chooser!=null)chooser.onReceiveValue(null);chooser=null;if(web!=null){web.stopLoading();web.destroy();}super.onDestroy();}
}
