package com.corperfusion.app;

import android.content.Context;
import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;
import android.print.PageRange;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android's WebView has no window.print() and no pop-up windows, so COR prints through
 * Android's print service instead (any printer, or "Save as PDF").
 * Called from app/lib/nativeFile.ts.
 */
@CapacitorPlugin(name = "CorPrint")
public class CorPrintPlugin extends Plugin {

    // Keeps the off-screen page alive until its print job finishes.
    private WebView htmlPrintView;

    /** Prints what's on screen, using the page's print CSS. */
    @PluginMethod
    public void printPage(PluginCall call) {
        String name = call.getString("name", "COR");
        getActivity().runOnUiThread(() -> startPrint(name, getBridge().getWebView(), call));
    }

    /** Prints a standalone HTML page (a single case record, for example). */
    @PluginMethod
    public void printHtml(PluginCall call) {
        String html = call.getString("html");
        if (html == null || html.isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }
        String name = call.getString("name", "COR");
        getActivity().runOnUiThread(() -> {
            WebView view = new WebView(getContext());
            view.setWebViewClient(new WebViewClient() {
                private boolean started = false;

                @Override
                public void onPageFinished(WebView v, String url) {
                    if (started) return;
                    started = true;
                    startPrint(name, v, call);
                }
            });
            htmlPrintView = view;
            view.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
        });
    }

    private void startPrint(String name, WebView view, PluginCall call) {
        PrintManager printManager = (PrintManager) getActivity().getSystemService(Context.PRINT_SERVICE);
        if (printManager == null) {
            htmlPrintView = null;
            call.reject("Printing isn't available on this device.");
            return;
        }
        final PrintDocumentAdapter inner = view.createPrintDocumentAdapter(name);
        // Wraps WebView's adapter so the web page hears back when the print screen closes.
        PrintDocumentAdapter adapter = new PrintDocumentAdapter() {
            @Override
            public void onStart() {
                inner.onStart();
            }

            @Override
            public void onLayout(
                PrintAttributes oldAttributes,
                PrintAttributes newAttributes,
                CancellationSignal cancellationSignal,
                LayoutResultCallback callback,
                Bundle extras
            ) {
                inner.onLayout(oldAttributes, newAttributes, cancellationSignal, callback, extras);
            }

            @Override
            public void onWrite(
                PageRange[] pages,
                ParcelFileDescriptor destination,
                CancellationSignal cancellationSignal,
                WriteResultCallback callback
            ) {
                inner.onWrite(pages, destination, cancellationSignal, callback);
            }

            @Override
            public void onFinish() {
                inner.onFinish();
                htmlPrintView = null;
                call.resolve();
            }
        };
        try {
            printManager.print(name, adapter, new PrintAttributes.Builder().build());
        } catch (Exception e) {
            htmlPrintView = null;
            call.reject("Couldn't open the print screen.", e);
        }
    }
}
