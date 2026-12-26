const path = require('path');
const {DefinePlugin, ProvidePlugin} = require('webpack');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const MonacoWebpackPlugin = require('monaco-editor-webpack-plugin');

const rawQuery = /[?&]raw(?:[=&]|$)/;

const base = {
    mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
    devtool: process.env.NODE_ENV === 'production' ? false : 'cheap-source-map',
    performance: {
        hints: false
    },
    resolve: {
        extensions: ['...', '.jsx'],
        fallback: {
            assert: require.resolve('assert/'),
            util: require.resolve('util/')
        }
    },
    ignoreWarnings: [
        {
            module: /react-virtualized/,
            message: /bpfrpt_proptype_WindowScroller/
        }
    ],
    module: {
        rules: [
            {
                resourceQuery: rawQuery,
                type: 'asset/source'
            },
            {
                test: /\.jsx?$/,
                resourceQuery: {not: [rawQuery]},
                loader: 'babel-loader',
                include: [
                    path.resolve(__dirname, 'src-renderer-webpack'),
                    /node_modules[\\/]scratch-[^\\/]+[\\/]src/,
                    /node_modules[\\/](htmlparser2|domhandler|domutils|dom-serializer|entities)[\\/]/,
                    /node_modules[\\/]pify/,
                    /node_modules[\\/]@vernier[\\/]godirect/
                ],
                options: {
                    babelrc: false,
                    presets: [
                        '@babel/preset-env',
                        ['@babel/preset-react', {runtime: 'classic'}]
                    ]
                }
            },
            {
                test: /\.js$/,
                resourceQuery: {not: [rawQuery]},
                include: path.resolve(__dirname, 'src-renderer-webpack'),
                type: 'javascript/auto'
            },
            {
                test: /\.(svg|png|wav|gif|jpg|mp3|woff2?|ttf|hex)$/,
                resourceQuery: {not: [rawQuery]},
                type: 'asset/resource',
                generator: {
                    filename: 'static/assets/[contenthash][ext]'
                }
            },
            {
                test: /\.css$/,
                resourceQuery: {not: [rawQuery]},
                include: /node_modules[\\/]monaco-editor/,
                use: [
                    {
                        loader: 'style-loader'
                    },
                    {
                        loader: 'css-loader'
                    }
                ]
            },
            {
                test: /\.css$/,
                resourceQuery: {not: [rawQuery]},
                exclude: /node_modules[\\/]monaco-editor/,
                use: [
                    {
                        loader: 'style-loader'
                    },
                    {
                        loader: 'css-loader',
                        options: {
                            modules: {
                                localIdentName: '[name]_[local]_[hash:base64:5]',
                                namedExport: false,
                                exportLocalsConvention: 'camelCase'
                            },
                            importLoaders: 1,
                            sourceMap: false
                        }
                    },
                    {
                        loader: 'postcss-loader',
                        options: {
                            postcssOptions: {
                                plugins: [
                                    'postcss-import',
                                    'postcss-simple-vars',
                                    'autoprefixer'
                                ]
                            }
                        }
                    }
                ]
            }
        ]
    }
}

module.exports = [
    {
        ...base,
        output: {
            path: path.resolve(__dirname, 'dist-renderer-webpack/editor/gui'),
            filename: 'index.js',
            chunkFilename: '[name].js',
            publicPath: '',
            clean: true
        },
        entry: './src-renderer-webpack/editor/gui/index.jsx',
        plugins: [
            new ProvidePlugin({process: require.resolve('process/browser')}),
            new DefinePlugin({
                'process.env.DEBUG': Boolean(process.env.DEBUG),
                'process.env.ROOT': '""',
                'process.env.ENABLE_WINDCHIMES': '""'
            }),
            new MonacoWebpackPlugin(),
            new CopyWebpackPlugin({
                patterns: [
                    {
                        from: 'node_modules/scratch-blocks/media',
                        to: 'static/blocks-media/default'
                    },
                    {
                        from: 'node_modules/scratch-blocks/media',
                        to: 'static/blocks-media/high-contrast'
                    },
                    {
                        from: 'node_modules/scratch-gui/src/lib/themes/blocks/high-contrast-media/blocks-media',
                        to: 'static/blocks-media/high-contrast',
                        force: true
                    },
                    {
                        context: 'src-renderer-webpack/editor/gui/',
                        from: '*.html'
                    }
                ]
            })
        ]
    },

    {
        ...base,
        output: {
            path: path.resolve(__dirname, 'dist-renderer-webpack/editor/addons'),
            filename: 'index.js',
            clean: true
        },
        entry: './src-renderer-webpack/editor/addons/index.jsx',
        plugins: [
            new CopyWebpackPlugin({
                patterns: [
                    {
                        context: 'src-renderer-webpack/editor/addons/',
                        from: '*.html'
                    }
                ]
            })
        ]
    }
];
